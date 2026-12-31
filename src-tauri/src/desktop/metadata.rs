use regex::Regex;
use serde::Serialize;
use std::sync::OnceLock;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct MetadataField {
    pub label: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct ImageProperties {
    pub format: String,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub color: Option<String>,
    pub exif: Vec<MetadataField>,
}

const MAX_IFD_ENTRIES: usize = 128;

pub fn is_image_path(path: &str) -> bool {
    let lower = path.to_ascii_lowercase();
    [
        ".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".ico", ".avif", ".svg", ".tif", ".tiff",
    ]
    .iter()
    .any(|ext| lower.ends_with(ext))
}

fn is_avif_header(bytes: &[u8]) -> bool {
    if bytes.get(4..8) != Some(b"ftyp") {
        return false;
    }
    if matches!(bytes.get(8..12), Some(b"avif" | b"avis")) {
        return true;
    }
    let Some(declared) = read_u32(bytes, 0, false).map(|n| n as usize) else {
        return false;
    };
    if declared == 1 {
        return false;
    }
    let end = if declared == 0 {
        bytes.len()
    } else {
        declared.min(bytes.len())
    };
    bytes.get(16..end).is_some_and(|brands| {
        brands
            .as_chunks::<4>()
            .0
            .iter()
            .any(|b| b == b"avif" || b == b"avis")
    })
}

fn is_bmp_header(bytes: &[u8]) -> bool {
    bytes.starts_with(b"BM")
        && read_u32(bytes, 14, true)
            .is_some_and(|dib| matches!(dib, 12 | 16 | 40 | 52 | 56 | 64 | 108 | 124))
}

pub(super) fn detect_image_mime(bytes: &[u8], path: &str) -> Option<&'static str> {
    match bytes {
        [137, 80, 78, 71, 13, 10, 26, 10, ..] => Some("png"),
        [255, 216, 255, ..] => Some("jpeg"),
        [71, 73, 70, 56, 55 | 57, 97, ..] => Some("gif"),
        _ if is_bmp_header(bytes) => Some("bmp"),
        [0, 0, 1, 0, ..] => Some("x-icon"),
        _ if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") => Some("webp"),
        _ if is_avif_header(bytes) => Some("avif"),
        _ if path.to_ascii_lowercase().ends_with(".svg") => Some("svg+xml"),
        _ => None,
    }
}

pub fn inspect_image(bytes: &[u8], path: &str) -> Option<ImageProperties> {
    if bytes.starts_with(b"II*\0") || bytes.starts_with(b"MM\0*") {
        return Some(parse_tiff_image(bytes));
    }
    Some(match detect_image_mime(bytes, path)? {
        "png" => parse_png(bytes),
        "jpeg" => parse_jpeg(bytes),
        "gif" => parse_gif(bytes),
        "webp" => parse_webp(bytes),
        "bmp" => parse_bmp(bytes),
        "x-icon" => parse_ico(bytes),
        "avif" => ImageProperties {
            format: "AVIF".into(),
            width: None,
            height: None,
            color: None,
            exif: Vec::new(),
        },
        "svg+xml" => parse_svg(bytes),
        _ => return None,
    })
}

fn read_u16(bytes: &[u8], offset: usize, le: bool) -> Option<u16> {
    let arr: [u8; 2] = bytes.get(offset..offset.checked_add(2)?)?.try_into().ok()?;
    Some(if le {
        u16::from_le_bytes(arr)
    } else {
        u16::from_be_bytes(arr)
    })
}

fn read_u32(bytes: &[u8], offset: usize, le: bool) -> Option<u32> {
    let arr: [u8; 4] = bytes.get(offset..offset.checked_add(4)?)?.try_into().ok()?;
    Some(if le {
        u32::from_le_bytes(arr)
    } else {
        u32::from_be_bytes(arr)
    })
}

fn parse_png(bytes: &[u8]) -> ImageProperties {
    let (mut width, mut height, mut color, mut exif) = (None, None, None, Vec::new());
    let mut off = 8usize;
    while let (Some(len), Some(kind)) = (read_u32(bytes, off, false), bytes.get(off + 4..off + 8)) {
        let Some(start) = off.checked_add(8) else {
            break;
        };
        let Some(end) = start
            .checked_add(len as usize)
            .filter(|&e| e <= bytes.len())
        else {
            break;
        };
        let data = &bytes[start..end];
        if kind == b"IHDR" && data.len() >= 10 {
            width = read_u32(data, 0, false);
            height = read_u32(data, 4, false);
            let space = match data[9] {
                0 => "Grayscale",
                2 => "RGB",
                3 => "Indexed",
                4 => "Grayscale + Alpha",
                6 => "RGBA",
                _ => "Unknown",
            };
            color = Some(format!("{space} ({}-bit)", data[8]));
        } else if kind == b"eXIf" {
            exif = parse_exif_block(data);
        } else if kind == b"IEND" {
            break;
        }
        let Some(next) = end.checked_add(4) else {
            break;
        };
        off = next;
    }
    ImageProperties {
        format: "PNG".into(),
        width,
        height,
        color,
        exif,
    }
}

fn parse_jpeg(bytes: &[u8]) -> ImageProperties {
    let (mut width, mut height, mut color, mut exif) = (None, None, None, Vec::new());
    let mut off = 2usize;
    while bytes.get(off) == Some(&0xFF) {
        while bytes.get(off) == Some(&0xFF) {
            off += 1;
        }
        let Some(&marker) = bytes.get(off) else { break };
        off += 1;
        if marker == 0xD9 || marker == 0xDA {
            break;
        }
        if matches!(marker, 0x01 | 0xD0..=0xD8) {
            continue;
        }
        let Some(seg_len) = read_u16(bytes, off, false)
            .map(usize::from)
            .filter(|&l| l >= 2)
        else {
            break;
        };
        let (Some(start), Some(end)) = (off.checked_add(2), off.checked_add(seg_len)) else {
            break;
        };
        if end > bytes.len() {
            break;
        }
        let payload = &bytes[start..end];
        if matches!(marker, 0xC0..=0xC3) && payload.len() >= 6 {
            height = read_u16(payload, 1, false).map(u32::from);
            width = read_u16(payload, 3, false).map(u32::from);
            let space = match payload[5] {
                1 => "Grayscale",
                3 => "YCbCr",
                4 => "CMYK",
                _ => "Color",
            };
            color = Some(format!("{space} ({}-bit)", payload[0]));
        } else if marker == 0xE1 && payload.starts_with(b"Exif\0\0") && exif.is_empty() {
            exif = parse_exif_block(&payload[6..]);
        }
        off = end;
    }
    ImageProperties {
        format: "JPEG".into(),
        width,
        height,
        color,
        exif,
    }
}

fn parse_gif(bytes: &[u8]) -> ImageProperties {
    ImageProperties {
        format: "GIF".into(),
        width: read_u16(bytes, 6, true).map(u32::from),
        height: read_u16(bytes, 8, true).map(u32::from),
        color: bytes
            .get(10)
            .filter(|p| **p & 0x80 != 0)
            .map(|p| format!("{}-bit palette", (p & 0x07) + 1)),
        exif: Vec::new(),
    }
}

fn parse_webp(bytes: &[u8]) -> ImageProperties {
    let (mut width, mut height, mut exif) = (None, None, Vec::new());
    let mut off = 12usize;
    while let (Some(fourcc), Some(len)) = (bytes.get(off..off + 4), read_u32(bytes, off + 4, true))
    {
        let Some(start) = off.checked_add(8) else {
            break;
        };
        let Some(end) = start
            .checked_add(len as usize)
            .filter(|&e| e <= bytes.len())
        else {
            break;
        };
        let data = &bytes[start..end];
        if fourcc == b"VP8X" && data.len() >= 10 {
            width = Some(u32::from_le_bytes([data[4], data[5], data[6], 0]) + 1);
            height = Some(u32::from_le_bytes([data[7], data[8], data[9], 0]) + 1);
        } else if fourcc == b"VP8 "
            && width.is_none()
            && data.len() >= 10
            && data[3..6] == [0x9d, 0x01, 0x2a]
        {
            width = read_u16(data, 6, true).map(|v| u32::from(v & 0x3fff));
            height = read_u16(data, 8, true).map(|v| u32::from(v & 0x3fff));
        } else if fourcc == b"VP8L" && width.is_none() && data.len() >= 5 && data[0] == 0x2f {
            let bits = read_u32(data, 1, true).unwrap_or(0);
            width = Some((bits & 0x3fff) + 1);
            height = Some(((bits >> 14) & 0x3fff) + 1);
        } else if fourcc == b"EXIF" && exif.is_empty() {
            exif = parse_exif_block(data.strip_prefix(b"Exif\0\0").unwrap_or(data));
        }
        let padded = (len as usize).saturating_add((len as usize) & 1);
        let Some(next) = start.checked_add(padded) else {
            break;
        };
        off = next;
    }
    ImageProperties {
        format: "WebP".into(),
        width,
        height,
        color: None,
        exif,
    }
}

fn parse_bmp(bytes: &[u8]) -> ImageProperties {
    let dib = read_u32(bytes, 14, true).unwrap_or(0);
    let (width, height, color) = if dib == 12 {
        (
            read_u16(bytes, 18, true).map(u32::from),
            read_u16(bytes, 20, true).map(u32::from),
            read_u16(bytes, 24, true).map(|b| format!("{b}-bit")),
        )
    } else if dib == 16 || dib >= 40 {
        let w = read_u32(bytes, 18, true)
            .map(|v| v as i32)
            .filter(|&w| w > 0)
            .map(|w| w as u32);
        let h = read_u32(bytes, 22, true).map(|v| (v as i32).unsigned_abs());
        let bpp = read_u16(bytes, 28, true).map(|b| format!("{b}-bit"));
        (w, h, bpp)
    } else {
        (None, None, None)
    };
    ImageProperties {
        format: "BMP".into(),
        width,
        height,
        color,
        exif: Vec::new(),
    }
}

fn parse_ico(bytes: &[u8]) -> ImageProperties {
    let dim = |i| {
        bytes
            .get(i)
            .map(|&v| if v == 0 { 256 } else { u32::from(v) })
    };
    ImageProperties {
        format: "ICO".into(),
        width: dim(6),
        height: dim(7),
        color: read_u16(bytes, 12, true)
            .filter(|&b| b > 0)
            .map(|b| format!("{b}-bit")),
        exif: Vec::new(),
    }
}

fn parse_tiff_image(bytes: &[u8]) -> ImageProperties {
    let (mut width, mut height) = (None, None);
    if let Some(reader) = TiffReader::new(bytes)
        && let Some(ifd0) = reader.first_ifd()
    {
        for entry in reader.entries(ifd0) {
            if entry.tag == 0x0100 {
                width = reader.read_uint(entry);
            } else if entry.tag == 0x0101 {
                height = reader.read_uint(entry);
            }
        }
    }
    ImageProperties {
        format: "TIFF".into(),
        width,
        height,
        color: None,
        exif: parse_exif_block(bytes),
    }
}

fn svg_scan_regex() -> Option<&'static Regex> {
    static RE: OnceLock<Option<Regex>> = OnceLock::new();
    RE.get_or_init(|| {
        // Skip comments, processing instructions, CDATA, and DOCTYPE (including internal subsets) before matching `<svg ...>`.
        Regex::new(
            r#"(?is)<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<!DOCTYPE\s(?:<!--[\s\S]*?-->|"[^"]*"|'[^']*'|\[(?:<!--[\s\S]*?-->|<\?[\s\S]*?\?>|"[^"]*"|'[^']*'|[^"'\]]+)*\]|[^"'\[\]>])+>|(<svg(?:[\s/>](?:"[^"]*"|'[^']*'|[^"'>])*)?)>"#,
        )
        .ok()
    })
    .as_ref()
}

fn svg_attr_regex() -> Option<&'static Regex> {
    static RE: OnceLock<Option<Regex>> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r#"(?i)([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'/>]+))"#).ok()
    })
    .as_ref()
}

fn parse_svg_number(raw: &str) -> Option<u32> {
    let parsed: f64 = raw.trim().trim_end_matches("px").trim().parse().ok()?;
    (parsed.is_finite() && parsed > 0.0 && parsed <= u32::MAX as f64).then(|| parsed.round() as u32)
}

fn parse_svg(bytes: &[u8]) -> ImageProperties {
    let (mut width, mut height, mut view_box) = (None, None, None);
    let text = String::from_utf8_lossy(bytes);
    if let (Some(scan), Some(attrs)) = (svg_scan_regex(), svg_attr_regex())
        && let Some(tag) = scan
            .captures_iter(&text)
            .find_map(|c| c.get(1).map(|m| m.as_str()))
    {
        for cap in attrs.captures_iter(tag) {
            let name = cap.get(1).map_or("", |m| m.as_str());
            let val = cap
                .get(2)
                .or_else(|| cap.get(3))
                .or_else(|| cap.get(4))
                .map_or("", |m| m.as_str());
            if name.eq_ignore_ascii_case("width") && width.is_none() {
                width = parse_svg_number(val);
            } else if name.eq_ignore_ascii_case("height") && height.is_none() {
                height = parse_svg_number(val);
            } else if name.eq_ignore_ascii_case("viewbox") && view_box.is_none() {
                view_box = Some(val.to_owned());
            }
        }
    }
    if (width.is_none() || height.is_none())
        && let Some(vb) = view_box
    {
        let parts: Vec<&str> = vb
            .split(|c: char| c.is_ascii_whitespace() || c == ',')
            .filter(|p| !p.is_empty())
            .collect();
        if parts.len() == 4 {
            width = width.or_else(|| parse_svg_number(parts[2]));
            height = height.or_else(|| parse_svg_number(parts[3]));
        }
    }
    ImageProperties {
        format: "SVG".into(),
        width,
        height,
        color: Some("Vector".into()),
        exif: Vec::new(),
    }
}

#[derive(Clone, Copy)]
struct IfdEntry {
    tag: u16,
    ty: u16,
    count: u32,
    raw: [u8; 4],
}

struct TiffReader<'a> {
    data: &'a [u8],
    le: bool,
}

impl<'a> TiffReader<'a> {
    fn new(data: &'a [u8]) -> Option<Self> {
        let le = match data.get(0..4)? {
            b"II*\0" => true,
            b"MM\0*" => false,
            _ => return None,
        };
        Some(Self { data, le })
    }

    fn first_ifd(&self) -> Option<usize> {
        usize::try_from(read_u32(self.data, 4, self.le)?).ok()
    }

    fn entries(&self, ifd_offset: usize) -> Vec<IfdEntry> {
        let Some(count) = read_u16(self.data, ifd_offset, self.le).map(usize::from) else {
            return Vec::new();
        };
        (0..count.min(MAX_IFD_ENTRIES))
            .map_while(|i| {
                let base = ifd_offset.checked_add(2)?.checked_add(i.checked_mul(12)?)?;
                Some(IfdEntry {
                    tag: read_u16(self.data, base, self.le)?,
                    ty: read_u16(self.data, base + 2, self.le)?,
                    count: read_u32(self.data, base + 4, self.le)?,
                    raw: self.data.get(base + 8..base + 12)?.try_into().ok()?,
                })
            })
            .collect()
    }

    fn value_slice(&self, entry: IfdEntry, unit: usize) -> Option<&'a [u8]> {
        let total = usize::try_from(entry.count).ok()?.checked_mul(unit)?;
        if total == 0 || total <= 4 {
            return None;
        }
        let off = usize::try_from(read_u32(&entry.raw, 0, self.le)?).ok()?;
        self.data.get(off..off.checked_add(total)?)
    }

    fn read_ascii(&self, entry: IfdEntry) -> Option<String> {
        if entry.ty != 2 || entry.count == 0 {
            return None;
        }
        let len = usize::try_from(entry.count).ok()?;
        let slice = if len <= 4 {
            entry.raw.get(..len)?
        } else {
            self.value_slice(entry, 1)?
        };
        let text = String::from_utf8_lossy(slice.split(|&b| b == 0).next().unwrap_or(slice))
            .trim()
            .to_owned();
        (!text.is_empty()).then_some(text)
    }

    fn read_u16(&self, entry: IfdEntry) -> Option<u16> {
        if entry.ty != 3 || entry.count == 0 {
            return None;
        }
        let src = if entry.count <= 2 {
            &entry.raw[..]
        } else {
            self.value_slice(entry, 2)?
        };
        read_u16(src, 0, self.le)
    }

    fn read_uint(&self, entry: IfdEntry) -> Option<u32> {
        match entry.ty {
            3 => self.read_u16(entry).map(u32::from),
            4 if entry.count == 1 => read_u32(&entry.raw, 0, self.le),
            4 if entry.count > 1 => read_u32(self.value_slice(entry, 4)?, 0, self.le),
            _ => None,
        }
    }

    fn read_byte(&self, entry: IfdEntry) -> Option<u8> {
        if entry.ty != 1 || entry.count == 0 {
            return None;
        }
        if entry.count <= 4 {
            Some(entry.raw[0])
        } else {
            self.value_slice(entry, 1)?.first().copied()
        }
    }

    fn read_rationals(&self, entry: IfdEntry, max: usize) -> Vec<(u32, u32)> {
        if entry.ty != 5 || entry.count == 0 {
            return Vec::new();
        }
        let Some(slice) = self.value_slice(entry, 8) else {
            return Vec::new();
        };
        slice
            .as_chunks::<8>()
            .0
            .iter()
            .take(max)
            .filter_map(|c| {
                let (n, d) = (read_u32(c, 0, self.le)?, read_u32(c, 4, self.le)?);
                (d != 0).then_some((n, d))
            })
            .collect()
    }
}

fn push_field(fields: &mut Vec<MetadataField>, label: &str, value: Option<String>) {
    if let Some(value) = value
        && !value.is_empty()
    {
        fields.push(MetadataField {
            label: label.into(),
            value,
        });
    }
}

fn normalize_zero(v: f64) -> f64 {
    if v == 0.0 { 0.0 } else { v }
}

fn format_exposure(num: u32, den: u32) -> String {
    if den == 0 || num == 0 {
        return String::new();
    }
    let val = f64::from(num) / f64::from(den);
    if val >= 1.0 {
        if (val - val.round()).abs() < 0.05 {
            format!("{} s", val.round() as u64)
        } else {
            format!("{val:.1} s")
        }
    } else {
        let denom = (1.0 / val).round() as u64;
        if denom > 1 {
            format!("1/{denom} s")
        } else {
            format!("{val:.2} s")
        }
    }
}

fn dms_to_decimal(parts: &[(u32, u32)], negative: bool) -> Option<f64> {
    if parts.len() != 3 {
        return None;
    }
    let r = |i: usize| f64::from(parts[i].0) / f64::from(parts[i].1);
    let total = r(0) + r(1) / 60.0 + r(2) / 3600.0;
    total
        .is_finite()
        .then(|| normalize_zero(if negative { -total } else { total }))
}

fn parse_exif_block(data: &[u8]) -> Vec<MetadataField> {
    let Some(reader) = TiffReader::new(data) else {
        return Vec::new();
    };
    let Some(ifd0) = reader.first_ifd() else {
        return Vec::new();
    };
    let mut fields = Vec::new();
    let (mut make, mut model, mut software, mut datetime, mut orientation) =
        (None, None, None, None, None);
    let (mut exif_ifd, mut gps_ifd) = (None, None);
    for entry in reader.entries(ifd0) {
        match entry.tag {
            0x010F => make = reader.read_ascii(entry),
            0x0110 => model = reader.read_ascii(entry),
            0x0112 => {
                orientation = reader.read_u16(entry).map(|c| match c {
                    1 => "Normal".into(),
                    2 => "Mirrored horizontal".into(),
                    3 => "Rotated 180°".into(),
                    4 => "Mirrored vertical".into(),
                    5 => "Mirrored & rotated 270°".into(),
                    6 => "Rotated 90° CW".into(),
                    7 => "Mirrored & rotated 90°".into(),
                    8 => "Rotated 270° CW".into(),
                    other => format!("Orientation {other}"),
                });
            }
            0x0131 => software = reader.read_ascii(entry),
            0x0132 => datetime = reader.read_ascii(entry),
            0x8769 => {
                exif_ifd = reader
                    .read_uint(entry)
                    .and_then(|o| usize::try_from(o).ok())
            }
            0x8825 => {
                gps_ifd = reader
                    .read_uint(entry)
                    .and_then(|o| usize::try_from(o).ok())
            }
            _ => {}
        }
    }
    let camera = match (make, model) {
        (Some(mk), Some(md)) if md.starts_with(&mk) => Some(md),
        (Some(mk), Some(md)) => Some(format!("{mk} {md}")),
        (mk, md) => mk.or(md),
    };
    push_field(&mut fields, "Camera", camera);

    let (mut date_taken, mut lens, mut exposure, mut aperture, mut iso) =
        (None, None, None, None, None);
    let (mut focal, mut focal_35, mut flash, mut color_space) = (None, None, None, None);
    if let Some(sub) = exif_ifd {
        for entry in reader.entries(sub) {
            match entry.tag {
                0x829A => {
                    exposure = reader
                        .read_rationals(entry, 1)
                        .first()
                        .map(|&(n, d)| format_exposure(n, d));
                }
                0x829D => {
                    aperture = reader
                        .read_rationals(entry, 1)
                        .first()
                        .map(|&(n, d)| f64::from(n) / f64::from(d))
                        .filter(|&f| f.is_finite() && f > 0.0)
                        .map(|f| format!("f/{f:.1}"));
                }
                0x8827 => iso = reader.read_uint(entry).map(|v| v.to_string()),
                0x9003 => date_taken = reader.read_ascii(entry),
                0x9209 => {
                    flash = reader
                        .read_u16(entry)
                        .map(|c| if c & 1 == 1 { "Fired" } else { "Did not fire" }.into());
                }
                0x920A => {
                    focal = reader
                        .read_rationals(entry, 1)
                        .first()
                        .map(|&(n, d)| f64::from(n) / f64::from(d))
                        .filter(|&m| m.is_finite() && m > 0.0)
                        .map(|m| {
                            if (m - m.round()).abs() < 0.05 {
                                format!("{} mm", m.round() as u32)
                            } else {
                                format!("{m:.1} mm")
                            }
                        });
                }
                0xA001 => {
                    color_space = reader.read_u16(entry).map(|c| match c {
                        1 => "sRGB".into(),
                        0xFFFF => "Uncalibrated".into(),
                        other => format!("Code {other}"),
                    });
                }
                0xA405 => focal_35 = reader.read_u16(entry).map(|v| format!("{v} mm")),
                0xA434 => lens = reader.read_ascii(entry),
                _ => {}
            }
        }
    }

    let focal_display = match (focal, focal_35) {
        (Some(f), Some(f35)) if f != f35 => Some(format!("{f} ({f35} equiv.)")),
        (Some(f), _) => Some(f),
        (None, Some(f35)) => Some(format!("{f35} equiv.")),
        (None, None) => None,
    };
    for (label, value) in [
        ("Lens", lens),
        ("Date taken", date_taken.or(datetime)),
        ("Exposure", exposure),
        ("Aperture", aperture),
        ("ISO", iso),
        ("Focal length", focal_display),
        ("Flash", flash),
        ("Color space", color_space),
        ("Orientation", orientation),
        ("Software", software),
    ] {
        push_field(&mut fields, label, value);
    }

    if let Some(gps) = gps_ifd {
        let (mut lat_ref, mut lon_ref, mut alt_ref, mut alt) = (None, None, None, None);
        let (mut lat, mut lon) = (Vec::new(), Vec::new());
        for entry in reader.entries(gps) {
            match entry.tag {
                0x0001 => lat_ref = reader.read_ascii(entry),
                0x0002 => lat = reader.read_rationals(entry, 3),
                0x0003 => lon_ref = reader.read_ascii(entry),
                0x0004 => lon = reader.read_rationals(entry, 3),
                0x0005 => alt_ref = reader.read_byte(entry),
                0x0006 => {
                    alt = reader
                        .read_rationals(entry, 1)
                        .first()
                        .map(|&(n, d)| f64::from(n) / f64::from(d))
                        .filter(|m| m.is_finite());
                }
                _ => {}
            }
        }
        let south = lat_ref
            .as_deref()
            .is_some_and(|r| r.eq_ignore_ascii_case("S"));
        let west = lon_ref
            .as_deref()
            .is_some_and(|r| r.eq_ignore_ascii_case("W"));
        if let (Some(lat_d), Some(lon_d)) =
            (dms_to_decimal(&lat, south), dms_to_decimal(&lon, west))
        {
            push_field(
                &mut fields,
                "GPS",
                Some(format!(
                    "{:.4}° {}, {:.4}° {}",
                    lat_d.abs(),
                    if south { "S" } else { "N" },
                    lon_d.abs(),
                    if west { "W" } else { "E" }
                )),
            );
        }
        if let Some(m) = alt {
            let signed = if alt_ref == Some(1) { -m } else { m };
            push_field(
                &mut fields,
                "Altitude",
                Some(format!("{:.1} m", normalize_zero(signed))),
            );
        }
    }

    fields
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    fn push_ifd_entry(buf: &mut Vec<u8>, tag: u16, ty: u16, count: u32, raw: [u8; 4]) {
        buf.extend_from_slice(&tag.to_le_bytes());
        buf.extend_from_slice(&ty.to_le_bytes());
        buf.extend_from_slice(&count.to_le_bytes());
        buf.extend_from_slice(&raw);
    }

    fn build_exif_le() -> Vec<u8> {
        let mut buf = b"II*\0\x08\x00\x00\x00".to_vec();
        buf.extend_from_slice(&3u16.to_le_bytes());
        push_ifd_entry(&mut buf, 0x010F, 2, 5, 50u32.to_le_bytes());
        push_ifd_entry(&mut buf, 0x0112, 3, 1, [6, 0, 0, 0]);
        push_ifd_entry(&mut buf, 0x8769, 4, 1, 56u32.to_le_bytes());
        buf.extend_from_slice(&0u32.to_le_bytes());
        buf.extend_from_slice(b"Acme\0\0");
        buf.extend_from_slice(&3u16.to_le_bytes());
        push_ifd_entry(&mut buf, 0x829A, 5, 1, 98u32.to_le_bytes());
        push_ifd_entry(&mut buf, 0x829D, 5, 1, 106u32.to_le_bytes());
        push_ifd_entry(&mut buf, 0x8827, 3, 1, [200, 0, 0, 0]);
        buf.extend_from_slice(&0u32.to_le_bytes());
        for v in [1u32, 250, 18, 10] {
            buf.extend_from_slice(&v.to_le_bytes());
        }
        buf
    }

    #[test]
    fn parses_jpeg_png_and_survives_malformed_inputs() {
        let exif = build_exif_le();
        let mut app1 = b"Exif\0\0".to_vec();
        app1.extend_from_slice(&exif);
        let mut jpeg = vec![0xFF, 0xD8, 0xFF, 0xE1];
        jpeg.extend_from_slice(&((app1.len() + 2) as u16).to_be_bytes());
        jpeg.extend_from_slice(&app1);
        jpeg.extend_from_slice(&[
            0xFF, 0xC0, 0x00, 0x0B, 8, 0x04, 0xB0, 0x06, 0x40, 3, 1, 0, 0, 0xFF, 0xD9,
        ]);
        let info = inspect_image(&jpeg, "photo.jpg").unwrap();
        assert_eq!(
            (
                info.format.as_str(),
                info.width,
                info.height,
                info.color.as_deref()
            ),
            ("JPEG", Some(1600), Some(1200), Some("YCbCr (8-bit)"))
        );
        for (label, value) in [
            ("Camera", "Acme"),
            ("Exposure", "1/250 s"),
            ("Aperture", "f/1.8"),
            ("ISO", "200"),
            ("Orientation", "Rotated 90° CW"),
        ] {
            assert!(info.exif.contains(&MetadataField {
                label: label.into(),
                value: value.into()
            }));
        }

        let mut png = vec![137, 80, 78, 71, 13, 10, 26, 10];
        png.extend_from_slice(&13u32.to_be_bytes());
        png.extend_from_slice(b"IHDR");
        png.extend_from_slice(&640u32.to_be_bytes());
        png.extend_from_slice(&480u32.to_be_bytes());
        png.extend_from_slice(&[8, 6, 0, 0, 0, 0, 0, 0, 0]);
        png.extend_from_slice(&(exif.len() as u32).to_be_bytes());
        png.extend_from_slice(b"eXIf");
        png.extend_from_slice(&exif);
        png.extend_from_slice(&0u32.to_be_bytes());
        let p = inspect_image(&png, "shot.png").unwrap();
        assert_eq!(
            (p.width, p.height, p.color.as_deref()),
            (Some(640), Some(480), Some("RGBA (8-bit)"))
        );
        assert!(!p.exif.is_empty());

        assert!(parse_exif_block(b"II*\0\x08\x00\x00\x00\xff\xff").is_empty());
        assert!(inspect_image(b"plain text", "notes.txt").is_none());
    }

    #[test]
    fn parses_svg_doctype_comments_quoted_attrs_and_multibyte_cutoff() {
        for svg in [
            br#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 30"></svg>"#.as_slice(),
            br#"<svg aria-label=" width='10' " width="20" height="30"></svg>"#,
            br#"<svg aria-label=">" width="20" height="30"></svg>"#,
            br#"<!-- <svg width="1" height="2"> --><svg width="20" height="30"></svg>"#,
            br#"<?xml version="1.0"?><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x" [<!ENTITY d "<svg width='1' height='2'>"><!-- ] <svg width="3" height="4"></svg> -->]><svg width="20" height="30"></svg>"#,
        ] {
            let info = inspect_image(svg, "logo.svg").unwrap();
            assert_eq!((info.format.as_str(), info.width, info.height), ("SVG", Some(20), Some(30)));
        }

        let mut cut = br#"<svg width="20" height="30"><!-- "#.to_vec();
        cut.resize(127, b'x');
        cut.extend_from_slice("é".as_bytes());
        let snap = &cut[..128];
        assert!(std::str::from_utf8(snap).is_err());
        let info = inspect_image(snap, "logo.svg").unwrap();
        assert_eq!((info.width, info.height), (Some(20), Some(30)));
    }

    #[test]
    fn parses_webp_avif_bmp_gif_tiff_and_gps_edge_cases() {
        for avif in [
            b"\x00\x00\x00\x18ftypavis\x00\x00\x00\x00avifmif1".as_slice(),
            b"\x00\x00\x00\x18ftypmif1\x00\x00\x00\x00avifmif1",
        ] {
            assert_eq!(inspect_image(avif, "x.avif").unwrap().format, "AVIF");
        }

        let mut webp = b"RIFF\x00\x00\x00\x00WEBPVP8X".to_vec();
        webp.extend_from_slice(&10u32.to_le_bytes());
        webp.extend_from_slice(&[0, 0, 0, 0, 98, 0, 0, 0xc6, 0, 0]);
        webp.extend_from_slice(b"VP8L");
        webp.extend_from_slice(&5u32.to_le_bytes());
        webp.extend_from_slice(&[0x2f, 0x09, 0xc0, 0x04, 0x00]);
        let w = inspect_image(&webp, "x.webp").unwrap();
        assert_eq!((w.width, w.height), (Some(99), Some(199)));

        assert!(!is_bmp_header(b"BMW owners manual\nhello"));
        let neg_bmp =
            b"BM\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x28\x00\x00\x00\xfb\xff\xff\xff";
        assert_eq!(inspect_image(neg_bmp, "x.bmp").unwrap().width, None);
        let mut os2 = [
            b"BM".as_slice(),
            &[0; 12],
            &16u32.to_le_bytes(),
            &640i32.to_le_bytes(),
            &480i32.to_le_bytes(),
            &1u16.to_le_bytes(),
            &24u16.to_le_bytes(),
        ]
        .concat();
        assert_eq!(
            (
                inspect_image(&os2, "a.bmp").unwrap().width,
                inspect_image(&os2, "a.bmp").unwrap().color.as_deref()
            ),
            (Some(640), Some("24-bit"))
        );
        os2.clear();
        let core = [
            b"BM".as_slice(),
            &[0; 12],
            &12u32.to_le_bytes(),
            &320u16.to_le_bytes(),
            &200u16.to_le_bytes(),
            &1u16.to_le_bytes(),
            &8u16.to_le_bytes(),
        ]
        .concat();
        assert_eq!(
            (
                inspect_image(&core, "c.bmp").unwrap().width,
                inspect_image(&core, "c.bmp").unwrap().color.as_deref()
            ),
            (Some(320), Some("8-bit"))
        );

        assert_eq!(
            inspect_image(b"GIF89a\x0a\x00\x14\x00\x00\x00\x00", "x.gif")
                .unwrap()
                .color,
            None
        );
        let tiff = b"II*\0\x08\x00\x00\x00\x01\x00\x12\x01\x03\x00\x02\x00\x00\x00\x06\x00\x00\x00\x00\x00\x00\x00";
        assert!(
            inspect_image(tiff, "x.tif")
                .unwrap()
                .exif
                .iter()
                .any(|f| f.value == "Rotated 90° CW")
        );

        // GPS: zero S/W hemisphere, negative-zero normalization, and out-of-line byte tag (count=5).
        let mut gps = b"II*\0\x08\x00\x00\x00".to_vec();
        gps.extend_from_slice(&1u16.to_le_bytes());
        push_ifd_entry(&mut gps, 0x8825, 4, 1, 26u32.to_le_bytes());
        gps.extend_from_slice(&0u32.to_le_bytes());
        gps.extend_from_slice(&6u16.to_le_bytes());
        push_ifd_entry(&mut gps, 0x0001, 2, 2, *b"S\0\0\0");
        push_ifd_entry(&mut gps, 0x0002, 5, 3, 104u32.to_le_bytes());
        push_ifd_entry(&mut gps, 0x0003, 2, 2, *b"W\0\0\0");
        push_ifd_entry(&mut gps, 0x0004, 5, 3, 128u32.to_le_bytes());
        push_ifd_entry(&mut gps, 0x0005, 1, 5, 160u32.to_le_bytes());
        push_ifd_entry(&mut gps, 0x0006, 5, 1, 152u32.to_le_bytes());
        gps.extend_from_slice(&0u32.to_le_bytes());
        for _ in 0..6 {
            gps.extend_from_slice(&0u32.to_le_bytes());
            gps.extend_from_slice(&1u32.to_le_bytes());
        }
        gps.extend_from_slice(&0u32.to_le_bytes());
        gps.extend_from_slice(&1u32.to_le_bytes());
        gps.extend_from_slice(&[1, 0, 0, 0, 0]);
        let fields = parse_exif_block(&gps);
        assert!(fields.contains(&MetadataField {
            label: "GPS".into(),
            value: "0.0000° S, 0.0000° W".into()
        }));
        assert!(fields.contains(&MetadataField {
            label: "Altitude".into(),
            value: "0.0 m".into()
        }));
        assert!(!fields.iter().any(|f| f.value.contains("-0.0")));

        // Out-of-line alt_ref=1 with non-zero altitude produces negative meters.
        gps[152..156].copy_from_slice(&1500u32.to_le_bytes());
        gps[156..160].copy_from_slice(&10u32.to_le_bytes());
        assert!(parse_exif_block(&gps).contains(&MetadataField {
            label: "Altitude".into(),
            value: "-150.0 m".into()
        }));
    }
}
