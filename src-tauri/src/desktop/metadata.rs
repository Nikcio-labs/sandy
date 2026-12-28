use serde::Serialize;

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

pub(crate) fn is_avif_header(bytes: &[u8]) -> bool {
    if bytes.get(4..8) != Some(b"ftyp") {
        return false;
    }
    let major = bytes.get(8..12);
    if major == Some(b"avif") || major == Some(b"avis") {
        return true;
    }
    let Some(size_bytes) = bytes.get(0..4) else {
        return false;
    };
    let declared =
        u32::from_be_bytes([size_bytes[0], size_bytes[1], size_bytes[2], size_bytes[3]]) as usize;
    if declared == 1 {
        return false;
    }
    let end = if declared == 0 {
        bytes.len()
    } else {
        declared.min(bytes.len())
    };
    let mut offset = 16usize;
    while offset < end {
        let Some(brand) = bytes.get(offset..offset + 4) else {
            break;
        };
        if brand == b"avif" || brand == b"avis" {
            return true;
        }
        offset += 4;
    }
    false
}

pub(crate) fn is_bmp_header(bytes: &[u8]) -> bool {
    if !bytes.starts_with(b"BM") || bytes.len() < 18 {
        return false;
    }
    let dib_size = u32::from_le_bytes([bytes[14], bytes[15], bytes[16], bytes[17]]);
    matches!(dib_size, 12 | 16 | 40 | 52 | 56 | 64 | 108 | 124)
}

pub fn inspect_image(bytes: &[u8], path: &str) -> Option<ImageProperties> {
    if bytes.starts_with(&[137, 80, 78, 71, 13, 10, 26, 10]) {
        return Some(parse_png(bytes));
    }
    if bytes.starts_with(&[255, 216, 255]) {
        return Some(parse_jpeg(bytes));
    }
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return Some(parse_gif(bytes));
    }
    if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        return Some(parse_webp(bytes));
    }
    if is_bmp_header(bytes) {
        return Some(parse_bmp(bytes));
    }
    if bytes.starts_with(&[0, 0, 1, 0]) {
        return Some(parse_ico(bytes));
    }
    if bytes.starts_with(b"II*\0") || bytes.starts_with(b"MM\0*") {
        return Some(parse_tiff_image(bytes));
    }
    if is_avif_header(bytes) {
        return Some(ImageProperties {
            format: "AVIF".into(),
            width: None,
            height: None,
            color: None,
            exif: Vec::new(),
        });
    }
    if path.to_ascii_lowercase().ends_with(".svg") {
        return Some(parse_svg(bytes));
    }
    None
}

fn u16_be(bytes: &[u8], offset: usize) -> Option<u16> {
    Some(u16::from_be_bytes([
        *bytes.get(offset)?,
        *bytes.get(offset + 1)?,
    ]))
}

fn u16_le(bytes: &[u8], offset: usize) -> Option<u16> {
    Some(u16::from_le_bytes([
        *bytes.get(offset)?,
        *bytes.get(offset + 1)?,
    ]))
}

fn u32_be(bytes: &[u8], offset: usize) -> Option<u32> {
    let slice = bytes.get(offset..offset.checked_add(4)?)?;
    Some(u32::from_be_bytes([slice[0], slice[1], slice[2], slice[3]]))
}

fn u32_le(bytes: &[u8], offset: usize) -> Option<u32> {
    let slice = bytes.get(offset..offset.checked_add(4)?)?;
    Some(u32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]]))
}

fn parse_png(bytes: &[u8]) -> ImageProperties {
    let mut width = None;
    let mut height = None;
    let mut color = None;
    let mut exif = Vec::new();
    let mut offset = 8usize;
    while let (Some(len), Some(kind)) = (u32_be(bytes, offset), bytes.get(offset + 4..offset + 8)) {
        let data_start = match offset.checked_add(8) {
            Some(v) => v,
            None => break,
        };
        let data_end = match data_start.checked_add(len as usize) {
            Some(v) if v <= bytes.len() => v,
            _ => break,
        };
        let data = &bytes[data_start..data_end];
        if kind == b"IHDR" && data.len() >= 10 {
            width = u32_be(data, 0);
            height = u32_be(data, 4);
            let depth = data[8];
            let color_type = match data[9] {
                0 => "Grayscale",
                2 => "RGB",
                3 => "Indexed",
                4 => "Grayscale + Alpha",
                6 => "RGBA",
                _ => "Unknown",
            };
            color = Some(format!("{color_type} ({depth}-bit)"));
        } else if kind == b"eXIf" {
            exif = parse_exif_block(data);
        } else if kind == b"IEND" {
            break;
        }
        offset = match data_end.checked_add(4) {
            Some(v) => v,
            None => break,
        };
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
    let mut width = None;
    let mut height = None;
    let mut color = None;
    let mut exif = Vec::new();
    let mut offset = 2usize;
    while offset < bytes.len() {
        if bytes.get(offset) != Some(&0xFF) {
            break;
        }
        while bytes.get(offset) == Some(&0xFF) {
            offset += 1;
        }
        let Some(&marker) = bytes.get(offset) else {
            break;
        };
        offset += 1;
        if marker == 0xD9 || marker == 0xDA {
            break;
        }
        if matches!(marker, 0x01 | 0xD0..=0xD8) {
            continue;
        }
        let Some(seg_len) = u16_be(bytes, offset).map(usize::from) else {
            break;
        };
        if seg_len < 2 {
            break;
        }
        let payload_start = match offset.checked_add(2) {
            Some(v) => v,
            None => break,
        };
        let payload_end = match offset.checked_add(seg_len) {
            Some(v) if v <= bytes.len() => v,
            _ => break,
        };
        let payload = &bytes[payload_start..payload_end];
        if matches!(marker, 0xC0..=0xC3) && payload.len() >= 6 {
            let precision = payload[0];
            height = u16_be(payload, 1).map(u32::from);
            width = u16_be(payload, 3).map(u32::from);
            let components = payload[5];
            let space = match components {
                1 => "Grayscale",
                3 => "YCbCr",
                4 => "CMYK",
                _ => "Color",
            };
            color = Some(format!("{space} ({precision}-bit)"));
        } else if marker == 0xE1 && payload.starts_with(b"Exif\0\0") && exif.is_empty() {
            exif = parse_exif_block(&payload[6..]);
        }
        offset = payload_end;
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
        width: u16_le(bytes, 6).map(u32::from),
        height: u16_le(bytes, 8).map(u32::from),
        color: bytes
            .get(10)
            .filter(|packed| **packed & 0x80 != 0)
            .map(|packed| format!("{}-bit palette", (packed & 0x07) + 1)),
        exif: Vec::new(),
    }
}

fn parse_webp(bytes: &[u8]) -> ImageProperties {
    let mut width = None;
    let mut height = None;
    let mut exif = Vec::new();
    let mut offset = 12usize;
    while let (Some(kind), Some(len)) = (bytes.get(offset..offset + 4), u32_le(bytes, offset + 4)) {
        let data_start = match offset.checked_add(8) {
            Some(v) => v,
            None => break,
        };
        let data_end = match data_start.checked_add(len as usize) {
            Some(v) if v <= bytes.len() => v,
            _ => break,
        };
        let data = &bytes[data_start..data_end];
        if kind == b"VP8X" && data.len() >= 10 {
            let w = u32::from_le_bytes([data[4], data[5], data[6], 0]);
            let h = u32::from_le_bytes([data[7], data[8], data[9], 0]);
            width = Some(w + 1);
            height = Some(h + 1);
        } else if kind == b"VP8L" && data.len() >= 5 && data[0] == 0x2F && width.is_none() {
            let bits = u32::from_le_bytes([data[1], data[2], data[3], data[4]]);
            width = Some((bits & 0x3FFF) + 1);
            height = Some(((bits >> 14) & 0x3FFF) + 1);
        } else if kind == b"VP8 "
            && data.len() >= 10
            && data[3..6] == [0x9D, 0x01, 0x2A]
            && width.is_none()
        {
            width = u16_le(data, 6).map(|v| u32::from(v & 0x3FFF));
            height = u16_le(data, 8).map(|v| u32::from(v & 0x3FFF));
        } else if kind == b"EXIF" && exif.is_empty() {
            let payload = data.strip_prefix(b"Exif\0\0").unwrap_or(data);
            exif = parse_exif_block(payload);
        }
        let padded = (len as usize).saturating_add((len as usize) & 1);
        offset = match data_start.checked_add(padded) {
            Some(v) => v,
            None => break,
        };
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
    let dib_size = u32_le(bytes, 14).unwrap_or(0);
    let (width, height, color) = if dib_size == 12 {
        (
            u16_le(bytes, 18).map(u32::from),
            u16_le(bytes, 20).map(u32::from),
            u16_le(bytes, 24).map(|b| format!("{b}-bit")),
        )
    } else if dib_size == 16 || dib_size >= 40 {
        let w = bytes
            .get(18..22)
            .map(|s| i32::from_le_bytes([s[0], s[1], s[2], s[3]]))
            .filter(|&w| w > 0)
            .map(|w| w as u32);
        let raw_h = bytes
            .get(22..26)
            .map(|s| i32::from_le_bytes([s[0], s[1], s[2], s[3]]).unsigned_abs());
        let bpp = u16_le(bytes, 28).map(|b| format!("{b}-bit"));
        (w, raw_h, bpp)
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
    let w = bytes
        .get(6)
        .map(|&v| if v == 0 { 256 } else { u32::from(v) });
    let h = bytes
        .get(7)
        .map(|&v| if v == 0 { 256 } else { u32::from(v) });
    ImageProperties {
        format: "ICO".into(),
        width: w,
        height: h,
        color: u16_le(bytes, 12)
            .filter(|&bpp| bpp > 0)
            .map(|b| format!("{b}-bit")),
        exif: Vec::new(),
    }
}

fn parse_tiff_image(bytes: &[u8]) -> ImageProperties {
    let mut width = None;
    let mut height = None;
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

fn is_doctype(rest: &str) -> bool {
    rest.len() >= 10
        && rest.as_bytes()[..9].eq_ignore_ascii_case(b"<!DOCTYPE")
        && rest.as_bytes()[9].is_ascii_whitespace()
}

fn skip_doctype(rest: &str) -> Option<usize> {
    let bytes = rest.as_bytes();
    let mut index = 9usize;
    let mut quote = None;
    let mut subset_depth = 0usize;
    while index < bytes.len() {
        if let Some(active) = quote {
            if bytes[index] == active {
                quote = None;
            }
            index += 1;
            continue;
        }
        match bytes[index] {
            b'"' | b'\'' => {
                quote = Some(bytes[index]);
                index += 1;
            }
            b'[' => {
                subset_depth += 1;
                index += 1;
            }
            b']' => {
                subset_depth = subset_depth.saturating_sub(1);
                index += 1;
            }
            b'<' if rest
                .get(index..)
                .is_some_and(|tail| tail.starts_with("<!--")) =>
            {
                let end = rest.get(index + 4..)?.find("-->")?;
                index += 4 + end + 3;
            }
            b'<' if rest.get(index..).is_some_and(|tail| tail.starts_with("<?")) => {
                let end = rest.get(index + 2..)?.find("?>")?;
                index += 2 + end + 2;
            }
            b'>' if subset_depth == 0 => return Some(index + 1),
            _ => index += 1,
        }
    }
    None
}

fn find_svg_opening_tag(text: &str) -> Option<&str> {
    let bytes = text.as_bytes();
    let mut search = 0usize;
    while let Some(rel) = text.get(search..)?.find('<') {
        let start = search + rel;
        let rest = text.get(start..)?;
        if rest.starts_with("<!--") {
            search = start + 4 + rest.get(4..)?.find("-->")? + 3;
            continue;
        }
        if rest.starts_with("<?") {
            search = start + 2 + rest.get(2..)?.find("?>")? + 2;
            continue;
        }
        if rest.starts_with("<![CDATA[") {
            search = start + 9 + rest.get(9..)?.find("]]>")? + 3;
            continue;
        }
        if is_doctype(rest) {
            search = start + skip_doctype(rest)?;
            continue;
        }
        if rest
            .get(..4)
            .is_some_and(|name| name.eq_ignore_ascii_case("<svg"))
            && matches!(
                bytes.get(start + 4).copied(),
                Some(b' ' | b'\t' | b'\r' | b'\n' | b'>' | b'/')
            )
        {
            let mut quote = None;
            for (offset, ch) in rest.char_indices() {
                if let Some(active) = quote {
                    if ch == active {
                        quote = None;
                    }
                } else if ch == '"' || ch == '\'' {
                    quote = Some(ch);
                } else if ch == '>' {
                    return rest.get(..offset);
                }
            }
            return None;
        }
        search = start + 1;
    }
    None
}

fn extract_attr(tag: &str, attr: &str) -> Option<String> {
    let bytes = tag.as_bytes();
    let mut index = 0usize;
    while index < bytes.len() {
        while index < bytes.len() && (bytes[index].is_ascii_whitespace() || bytes[index] == b'/') {
            index += 1;
        }
        if index >= bytes.len() {
            break;
        }
        let name_start = index;
        while index < bytes.len()
            && !bytes[index].is_ascii_whitespace()
            && !matches!(bytes[index], b'=' | b'/' | b'>')
        {
            index += 1;
        }
        if index == name_start {
            index += 1;
            continue;
        }
        let name = tag.get(name_start..index)?;
        while index < bytes.len() && bytes[index].is_ascii_whitespace() {
            index += 1;
        }
        let mut value = None;
        if index < bytes.len() && bytes[index] == b'=' {
            index += 1;
            while index < bytes.len() && bytes[index].is_ascii_whitespace() {
                index += 1;
            }
            if index < bytes.len() && matches!(bytes[index], b'"' | b'\'') {
                let quote = bytes[index];
                index += 1;
                let value_start = index;
                while index < bytes.len() && bytes[index] != quote {
                    index += 1;
                }
                value = tag.get(value_start..index);
                if index < bytes.len() {
                    index += 1;
                }
            } else {
                let value_start = index;
                while index < bytes.len()
                    && !bytes[index].is_ascii_whitespace()
                    && !matches!(bytes[index], b'>' | b'/')
                {
                    index += 1;
                }
                value = tag.get(value_start..index);
            }
        }
        if name.eq_ignore_ascii_case(attr) {
            return value.map(String::from);
        }
    }
    None
}

fn parse_svg_number(raw: &str) -> Option<u32> {
    let trimmed = raw.trim().trim_end_matches("px").trim();
    let parsed: f64 = trimmed.parse().ok()?;
    if !parsed.is_finite() || parsed <= 0.0 || parsed > u32::MAX as f64 {
        return None;
    }
    Some(parsed.round() as u32)
}

fn parse_svg(bytes: &[u8]) -> ImageProperties {
    let mut width = None;
    let mut height = None;
    let text = String::from_utf8_lossy(bytes);
    if let Some(tag) = find_svg_opening_tag(&text) {
        width = extract_attr(tag, "width").and_then(|v| parse_svg_number(&v));
        height = extract_attr(tag, "height").and_then(|v| parse_svg_number(&v));
        if (width.is_none() || height.is_none())
            && let Some(view_box) = extract_attr(tag, "viewbox")
        {
            let parts: Vec<&str> = view_box
                .split(|ch: char| ch.is_ascii_whitespace() || ch == ',')
                .filter(|p| !p.is_empty())
                .collect();
            if parts.len() == 4 {
                width = width.or_else(|| parse_svg_number(parts[2]));
                height = height.or_else(|| parse_svg_number(parts[3]));
            }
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
    field_type: u16,
    count: u32,
    raw_value: [u8; 4],
}

struct TiffReader<'a> {
    data: &'a [u8],
    little_endian: bool,
}

impl<'a> TiffReader<'a> {
    fn new(data: &'a [u8]) -> Option<Self> {
        let little_endian = match data.get(0..4)? {
            b"II*\0" => true,
            b"MM\0*" => false,
            _ => return None,
        };
        Some(Self {
            data,
            little_endian,
        })
    }

    fn u16_at(&self, offset: usize) -> Option<u16> {
        if self.little_endian {
            u16_le(self.data, offset)
        } else {
            u16_be(self.data, offset)
        }
    }

    fn u32_at(&self, offset: usize) -> Option<u32> {
        if self.little_endian {
            u32_le(self.data, offset)
        } else {
            u32_be(self.data, offset)
        }
    }

    fn first_ifd(&self) -> Option<usize> {
        usize::try_from(self.u32_at(4)?).ok()
    }

    fn entries(&self, ifd_offset: usize) -> Vec<IfdEntry> {
        let Some(count) = self.u16_at(ifd_offset).map(usize::from) else {
            return Vec::new();
        };
        let capped = count.min(MAX_IFD_ENTRIES);
        let mut out = Vec::with_capacity(capped);
        for index in 0..capped {
            let Some(base) = ifd_offset
                .checked_add(2)
                .and_then(|v| v.checked_add(index.saturating_mul(12)))
            else {
                break;
            };
            let (Some(tag), Some(field_type), Some(val_count), Some(raw)) = (
                self.u16_at(base),
                self.u16_at(base + 2),
                self.u32_at(base + 4),
                self.data.get(base + 8..base + 12),
            ) else {
                break;
            };
            out.push(IfdEntry {
                tag,
                field_type,
                count: val_count,
                raw_value: [raw[0], raw[1], raw[2], raw[3]],
            });
        }
        out
    }

    fn value_offset(&self, entry: IfdEntry, unit_size: usize) -> Option<usize> {
        let total = usize::try_from(entry.count).ok()?.checked_mul(unit_size)?;
        if total <= 4 {
            return None;
        }
        let off = if self.little_endian {
            u32::from_le_bytes(entry.raw_value)
        } else {
            u32::from_be_bytes(entry.raw_value)
        };
        let start = usize::try_from(off).ok()?;
        let end = start.checked_add(total)?;
        (end <= self.data.len()).then_some(start)
    }

    fn read_ascii(&self, entry: IfdEntry) -> Option<String> {
        if entry.field_type != 2 || entry.count == 0 {
            return None;
        }
        let len = usize::try_from(entry.count).ok()?;
        let slice = if len <= 4 {
            entry.raw_value.get(..len)?
        } else {
            let start = self.value_offset(entry, 1)?;
            self.data.get(start..start.checked_add(len)?)?
        };
        let trimmed = slice.split(|&b| b == 0).next().unwrap_or(slice);
        let text = String::from_utf8_lossy(trimmed).trim().to_owned();
        (!text.is_empty()).then_some(text)
    }

    fn read_u16(&self, entry: IfdEntry) -> Option<u16> {
        if entry.field_type != 3 || entry.count == 0 {
            return None;
        }
        if entry.count <= 2 {
            Some(if self.little_endian {
                u16::from_le_bytes([entry.raw_value[0], entry.raw_value[1]])
            } else {
                u16::from_be_bytes([entry.raw_value[0], entry.raw_value[1]])
            })
        } else {
            let start = self.value_offset(entry, 2)?;
            self.u16_at(start)
        }
    }

    fn read_uint(&self, entry: IfdEntry) -> Option<u32> {
        match entry.field_type {
            3 => self.read_u16(entry).map(u32::from),
            4 if entry.count == 1 => Some(if self.little_endian {
                u32::from_le_bytes(entry.raw_value)
            } else {
                u32::from_be_bytes(entry.raw_value)
            }),
            4 if entry.count > 1 => self.value_offset(entry, 4).and_then(|s| self.u32_at(s)),
            _ => None,
        }
    }

    fn read_rationals(&self, entry: IfdEntry, max: usize) -> Vec<(u32, u32)> {
        if entry.field_type != 5 || entry.count == 0 {
            return Vec::new();
        }
        let Some(start) = self.value_offset(entry, 8) else {
            return Vec::new();
        };
        let count = usize::try_from(entry.count).unwrap_or(0).min(max);
        let mut out = Vec::with_capacity(count);
        for index in 0..count {
            let Some(off) = start.checked_add(index.saturating_mul(8)) else {
                break;
            };
            let (Some(num), Some(den)) = (self.u32_at(off), self.u32_at(off + 4)) else {
                break;
            };
            if den != 0 {
                out.push((num, den));
            }
        }
        out
    }

    fn read_byte(&self, entry: IfdEntry) -> Option<u8> {
        if entry.field_type != 1 || entry.count == 0 {
            return None;
        }
        if entry.count <= 4 {
            Some(entry.raw_value[0])
        } else {
            let start = self.value_offset(entry, 1)?;
            self.data.get(start).copied()
        }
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

fn normalize_zero(value: f64) -> f64 {
    if value == 0.0 { 0.0 } else { value }
}

fn dms_to_decimal(parts: &[(u32, u32)], negative: bool) -> Option<f64> {
    if parts.len() != 3 {
        return None;
    }
    let deg = f64::from(parts[0].0) / f64::from(parts[0].1);
    let min = f64::from(parts[1].0) / f64::from(parts[1].1);
    let sec = f64::from(parts[2].0) / f64::from(parts[2].1);
    let total = deg + min / 60.0 + sec / 3600.0;
    if !total.is_finite() {
        return None;
    }
    Some(normalize_zero(if negative { -total } else { total }))
}

fn parse_exif_block(data: &[u8]) -> Vec<MetadataField> {
    let Some(reader) = TiffReader::new(data) else {
        return Vec::new();
    };
    let Some(ifd0) = reader.first_ifd() else {
        return Vec::new();
    };
    let mut fields = Vec::new();
    let mut make = None;
    let mut model = None;
    let mut exif_ifd = None;
    let mut gps_ifd = None;
    let mut orientation = None;
    let mut software = None;
    let mut datetime = None;

    for entry in reader.entries(ifd0) {
        match entry.tag {
            0x010F => make = reader.read_ascii(entry),
            0x0110 => model = reader.read_ascii(entry),
            0x0112 => {
                orientation = reader.read_u16(entry).map(|code| match code {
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
        (Some(mk), None) => Some(mk),
        (None, Some(md)) => Some(md),
        (None, None) => None,
    };
    push_field(&mut fields, "Camera", camera);

    let mut date_taken = None;
    let mut lens = None;
    let mut exposure = None;
    let mut aperture = None;
    let mut iso = None;
    let mut focal = None;
    let mut focal_35 = None;
    let mut flash = None;
    let mut color_space = None;

    if let Some(sub_offset) = exif_ifd {
        for entry in reader.entries(sub_offset) {
            match entry.tag {
                0x829A => {
                    if let Some(&(num, den)) = reader.read_rationals(entry, 1).first() {
                        exposure = Some(format_exposure(num, den));
                    }
                }
                0x829D => {
                    if let Some(&(num, den)) = reader.read_rationals(entry, 1).first() {
                        let f = f64::from(num) / f64::from(den);
                        if f.is_finite() && f > 0.0 {
                            aperture = Some(format!("f/{f:.1}"));
                        }
                    }
                }
                0x8827 => iso = reader.read_uint(entry).map(|v| v.to_string()),
                0x9003 => date_taken = reader.read_ascii(entry),
                0x9209 => {
                    flash = reader.read_u16(entry).map(|code| {
                        if code & 1 == 1 {
                            "Fired".into()
                        } else {
                            "Did not fire".into()
                        }
                    });
                }
                0x920A => {
                    if let Some(&(num, den)) = reader.read_rationals(entry, 1).first() {
                        let mm = f64::from(num) / f64::from(den);
                        if mm.is_finite() && mm > 0.0 {
                            focal = Some(if (mm - mm.round()).abs() < 0.05 {
                                format!("{} mm", mm.round() as u32)
                            } else {
                                format!("{mm:.1} mm")
                            });
                        }
                    }
                }
                0xA001 => {
                    color_space = reader.read_u16(entry).map(|code| match code {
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

    push_field(&mut fields, "Lens", lens);
    push_field(&mut fields, "Date taken", date_taken.or(datetime));
    push_field(&mut fields, "Exposure", exposure);
    push_field(&mut fields, "Aperture", aperture);
    push_field(&mut fields, "ISO", iso);
    let focal_display = match (focal, focal_35) {
        (Some(f), Some(f35)) if f != f35 => Some(format!("{f} ({f35} equiv.)")),
        (Some(f), _) => Some(f),
        (None, Some(f35)) => Some(format!("{f35} equiv.")),
        (None, None) => None,
    };
    push_field(&mut fields, "Focal length", focal_display);
    push_field(&mut fields, "Flash", flash);
    push_field(&mut fields, "Color space", color_space);
    push_field(&mut fields, "Orientation", orientation);
    push_field(&mut fields, "Software", software);

    if let Some(gps_offset) = gps_ifd {
        let mut lat_ref = None;
        let mut lat = Vec::new();
        let mut lon_ref = None;
        let mut lon = Vec::new();
        let mut alt_ref = None;
        let mut alt = None;
        for entry in reader.entries(gps_offset) {
            match entry.tag {
                0x0001 => lat_ref = reader.read_ascii(entry),
                0x0002 => lat = reader.read_rationals(entry, 3),
                0x0003 => lon_ref = reader.read_ascii(entry),
                0x0004 => lon = reader.read_rationals(entry, 3),
                0x0005 => alt_ref = reader.read_byte(entry),
                0x0006 => {
                    if let Some(&(num, den)) = reader.read_rationals(entry, 1).first() {
                        let meters = f64::from(num) / f64::from(den);
                        if meters.is_finite() {
                            alt = Some(meters);
                        }
                    }
                }
                _ => {}
            }
        }
        let lat_south = lat_ref
            .as_deref()
            .is_some_and(|reference| reference.eq_ignore_ascii_case("S"));
        let lon_west = lon_ref
            .as_deref()
            .is_some_and(|reference| reference.eq_ignore_ascii_case("W"));
        if let (Some(lat_dec), Some(lon_dec)) = (
            dms_to_decimal(&lat, lat_south),
            dms_to_decimal(&lon, lon_west),
        ) {
            let lat_dir = if lat_south { "S" } else { "N" };
            let lon_dir = if lon_west { "W" } else { "E" };
            push_field(
                &mut fields,
                "GPS",
                Some(format!(
                    "{:.4}° {lat_dir}, {:.4}° {lon_dir}",
                    lat_dec.abs(),
                    lon_dec.abs()
                )),
            );
        }
        if let Some(meters) = alt {
            let signed = if alt_ref == Some(1) { -meters } else { meters };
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

    fn build_exif_le() -> Vec<u8> {
        let mut buf = Vec::new();
        buf.extend_from_slice(b"II*\0");
        buf.extend_from_slice(&8u32.to_le_bytes());
        // IFD0 at 8: 3 entries (Make, Orientation, ExifIFD) = 2 + 36 + 4 = 42 -> ends at 50
        buf.extend_from_slice(&3u16.to_le_bytes());
        let make = b"Acme\0";
        let make_off = 50u32;
        let exif_off = 56u32;
        // Make (0x010F), ASCII (2)
        buf.extend_from_slice(&0x010Fu16.to_le_bytes());
        buf.extend_from_slice(&2u16.to_le_bytes());
        buf.extend_from_slice(&(make.len() as u32).to_le_bytes());
        buf.extend_from_slice(&make_off.to_le_bytes());
        // Orientation (0x0112), SHORT (3)
        buf.extend_from_slice(&0x0112u16.to_le_bytes());
        buf.extend_from_slice(&3u16.to_le_bytes());
        buf.extend_from_slice(&1u32.to_le_bytes());
        buf.extend_from_slice(&6u16.to_le_bytes());
        buf.extend_from_slice(&0u16.to_le_bytes());
        // ExifIFD (0x8769), LONG (4)
        buf.extend_from_slice(&0x8769u16.to_le_bytes());
        buf.extend_from_slice(&4u16.to_le_bytes());
        buf.extend_from_slice(&1u32.to_le_bytes());
        buf.extend_from_slice(&exif_off.to_le_bytes());
        buf.extend_from_slice(&0u32.to_le_bytes());
        // Make string at 50 (padded to 56)
        buf.extend_from_slice(make);
        buf.push(0);
        // ExifIFD at 56: 3 entries (ExposureTime, FNumber, ISO) = 2 + 36 + 4 = 42 -> ends at 98
        let exp_off = 98u32;
        let fnum_off = 106u32;
        buf.extend_from_slice(&3u16.to_le_bytes());
        // ExposureTime (0x829A)
        buf.extend_from_slice(&0x829Au16.to_le_bytes());
        buf.extend_from_slice(&5u16.to_le_bytes());
        buf.extend_from_slice(&1u32.to_le_bytes());
        buf.extend_from_slice(&exp_off.to_le_bytes());
        // FNumber (0x829D)
        buf.extend_from_slice(&0x829Du16.to_le_bytes());
        buf.extend_from_slice(&5u16.to_le_bytes());
        buf.extend_from_slice(&1u32.to_le_bytes());
        buf.extend_from_slice(&fnum_off.to_le_bytes());
        // ISO (0x8827)
        buf.extend_from_slice(&0x8827u16.to_le_bytes());
        buf.extend_from_slice(&3u16.to_le_bytes());
        buf.extend_from_slice(&1u32.to_le_bytes());
        buf.extend_from_slice(&200u16.to_le_bytes());
        buf.extend_from_slice(&0u16.to_le_bytes());
        buf.extend_from_slice(&0u32.to_le_bytes());
        // Rationals
        buf.extend_from_slice(&1u32.to_le_bytes());
        buf.extend_from_slice(&250u32.to_le_bytes());
        buf.extend_from_slice(&18u32.to_le_bytes());
        buf.extend_from_slice(&10u32.to_le_bytes());
        buf
    }

    #[test]
    fn parses_jpeg_dimensions_and_exif_fields() {
        let mut jpeg = vec![0xFF, 0xD8];
        let mut app1 = b"Exif\0\0".to_vec();
        app1.extend_from_slice(&build_exif_le());
        jpeg.extend_from_slice(&[0xFF, 0xE1]);
        jpeg.extend_from_slice(&((app1.len() + 2) as u16).to_be_bytes());
        jpeg.extend_from_slice(&app1);
        // SOF0: 8-bit, 1200x1600, 3 components
        jpeg.extend_from_slice(&[
            0xFF, 0xC0, 0x00, 0x0B, 8, 0x04, 0xB0, 0x06, 0x40, 3, 1, 0, 0,
        ]);
        jpeg.extend_from_slice(&[0xFF, 0xD9]);

        let info = inspect_image(&jpeg, "photo.jpg").unwrap();
        assert_eq!(info.format, "JPEG");
        assert_eq!(info.width, Some(1600));
        assert_eq!(info.height, Some(1200));
        assert_eq!(info.color.as_deref(), Some("YCbCr (8-bit)"));
        assert!(info.exif.contains(&MetadataField {
            label: "Camera".into(),
            value: "Acme".into()
        }));
        assert!(info.exif.contains(&MetadataField {
            label: "Exposure".into(),
            value: "1/250 s".into()
        }));
        assert!(info.exif.contains(&MetadataField {
            label: "Aperture".into(),
            value: "f/1.8".into()
        }));
        assert!(info.exif.contains(&MetadataField {
            label: "ISO".into(),
            value: "200".into()
        }));
        assert!(info.exif.contains(&MetadataField {
            label: "Orientation".into(),
            value: "Rotated 90° CW".into()
        }));
    }

    #[test]
    fn parses_png_svg_and_survives_truncated_exif() {
        let mut png = vec![137, 80, 78, 71, 13, 10, 26, 10];
        png.extend_from_slice(&13u32.to_be_bytes());
        png.extend_from_slice(b"IHDR");
        png.extend_from_slice(&640u32.to_be_bytes());
        png.extend_from_slice(&480u32.to_be_bytes());
        png.extend_from_slice(&[8, 6, 0, 0, 0]);
        png.extend_from_slice(&0u32.to_be_bytes());
        let exif = build_exif_le();
        png.extend_from_slice(&(exif.len() as u32).to_be_bytes());
        png.extend_from_slice(b"eXIf");
        png.extend_from_slice(&exif);
        png.extend_from_slice(&0u32.to_be_bytes());
        let info = inspect_image(&png, "shot.png").unwrap();
        assert_eq!(info.width, Some(640));
        assert_eq!(info.height, Some(480));
        assert_eq!(info.color.as_deref(), Some("RGBA (8-bit)"));
        assert!(!info.exif.is_empty());

        let svg = br#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120"></svg>"#;
        let svg_info = inspect_image(svg, "logo.svg").unwrap();
        assert_eq!(svg_info.format, "SVG");
        assert_eq!(svg_info.width, Some(160));
        assert_eq!(svg_info.height, Some(120));

        assert!(parse_exif_block(b"II*\0\x08\x00\x00\x00\xff\xff").is_empty());
        assert!(inspect_image(b"plain text", "notes.txt").is_none());
    }

    #[test]
    fn handles_svg_attributes_avif_brands_webp_dimensions_bmp_gif_and_short_arrays() {
        let svg = br#"<svg aria-label=" width='10' " width="20" height="30"></svg>"#;
        let info = inspect_image(svg, "x.svg").unwrap();
        assert_eq!((info.width, info.height), (Some(20), Some(30)));
        let quoted_gt = br#"<svg aria-label=">" width="20" height="30"></svg>"#;
        let info = inspect_image(quoted_gt, "x.svg").unwrap();
        assert_eq!((info.width, info.height), (Some(20), Some(30)));
        let commented = br#"<!-- <svg width="1" height="2"> --><svg width="20" height="30"></svg>"#;
        let info = inspect_image(commented, "x.svg").unwrap();
        assert_eq!((info.width, info.height), (Some(20), Some(30)));

        let avis = b"\x00\x00\x00\x18ftypavis\x00\x00\x00\x00avifmif1";
        assert_eq!(inspect_image(avis, "x.avif").unwrap().format, "AVIF");
        let mif1 = b"\x00\x00\x00\x18ftypmif1\x00\x00\x00\x00avifmif1";
        assert_eq!(inspect_image(mif1, "x.avif").unwrap().format, "AVIF");

        let mut webp = b"RIFF\x00\x00\x00\x00WEBPVP8X".to_vec();
        webp.extend_from_slice(&10u32.to_le_bytes());
        webp.extend_from_slice(&[0, 0, 0, 0, 98, 0, 0, 0xc6, 0, 0]);
        webp.extend_from_slice(b"VP8L");
        webp.extend_from_slice(&5u32.to_le_bytes());
        webp.extend_from_slice(&[0x2f, 0x09, 0xc0, 0x04, 0x00]);
        let info = inspect_image(&webp, "x.webp").unwrap();
        assert_eq!((info.width, info.height), (Some(99), Some(199)));

        let bmp =
            b"BM\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x28\x00\x00\x00\xfb\xff\xff\xff";
        assert_eq!(inspect_image(bmp, "x.bmp").unwrap().width, None);
        assert!(!is_bmp_header(b"BMW owners manual\nhello"));

        let gif = b"GIF89a\x0a\x00\x14\x00\x00\x00\x00";
        assert_eq!(inspect_image(gif, "x.gif").unwrap().color, None);

        let tiff = b"II*\0\x08\x00\x00\x00\x01\x00\x12\x01\x03\x00\x02\x00\x00\x00\x06\x00\x00\x00\x00\x00\x00\x00";
        let info = inspect_image(tiff, "x.tif").unwrap();
        assert!(info.exif.contains(&MetadataField {
            label: "Orientation".into(),
            value: "Rotated 90° CW".into()
        }));
    }

    #[test]
    fn parses_svg_when_snapshot_cuts_a_multibyte_character() {
        let mut svg =
            br#"<svg xmlns="http://www.w3.org/2000/svg" width="20" height="30"><!-- "#.to_vec();
        let cutoff = 262_144usize;
        while svg.len() < cutoff - 1 {
            svg.push(b'x');
        }
        assert_eq!(svg.len(), cutoff - 1);
        svg.extend_from_slice("é".as_bytes());
        svg.extend_from_slice(b" --></svg>");
        let snapshot = &svg[..cutoff];
        assert!(std::str::from_utf8(snapshot).is_err());
        let info = inspect_image(snapshot, "logo.svg").unwrap();
        assert_eq!((info.width, info.height), (Some(20), Some(30)));
    }

    #[test]
    fn skips_doctype_internal_subsets_and_quoted_markup_before_svg_root() {
        let svg = br#"<?xml version="1.0"?>
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd" [
  <!ENTITY decoy "<svg width='1' height='2'>">
  <!ATTLIST svg xmlns CDATA "http://www.w3.org/2000/svg">
  <!-- ] <svg width="3" height="4"></svg> -->
]>
<svg width="20" height="30"></svg>"#;
        let info = inspect_image(svg, "logo.svg").unwrap();
        assert_eq!((info.width, info.height), (Some(20), Some(30)));
    }

    #[test]
    fn parses_os2_v2_16_byte_bmp_header_and_core_header() {
        let mut bmp = b"BM".to_vec();
        bmp.extend_from_slice(&[0u8; 12]);
        bmp.extend_from_slice(&16u32.to_le_bytes());
        bmp.extend_from_slice(&640i32.to_le_bytes());
        bmp.extend_from_slice(&480i32.to_le_bytes());
        bmp.extend_from_slice(&1u16.to_le_bytes());
        bmp.extend_from_slice(&24u16.to_le_bytes());
        let info = inspect_image(&bmp, "os2.bmp").unwrap();
        assert_eq!((info.width, info.height), (Some(640), Some(480)));
        assert_eq!(info.color.as_deref(), Some("24-bit"));

        let mut core = b"BM".to_vec();
        core.extend_from_slice(&[0u8; 12]);
        core.extend_from_slice(&12u32.to_le_bytes());
        core.extend_from_slice(&320u16.to_le_bytes());
        core.extend_from_slice(&200u16.to_le_bytes());
        core.extend_from_slice(&1u16.to_le_bytes());
        core.extend_from_slice(&8u16.to_le_bytes());
        let info = inspect_image(&core, "core.bmp").unwrap();
        assert_eq!((info.width, info.height), (Some(320), Some(200)));
        assert_eq!(info.color.as_deref(), Some("8-bit"));
    }

    #[test]
    fn reads_out_of_line_exif_byte_values() {
        let gps_ifd = 26u32;
        let alt_offset = 64u32;
        let alt_rational = 56u32;
        let mut exif = Vec::new();
        exif.extend_from_slice(b"II*\0");
        exif.extend_from_slice(&8u32.to_le_bytes());
        exif.extend_from_slice(&1u16.to_le_bytes());
        exif.extend_from_slice(&0x8825u16.to_le_bytes());
        exif.extend_from_slice(&4u16.to_le_bytes());
        exif.extend_from_slice(&1u32.to_le_bytes());
        exif.extend_from_slice(&gps_ifd.to_le_bytes());
        exif.extend_from_slice(&0u32.to_le_bytes());
        exif.extend_from_slice(&2u16.to_le_bytes());
        exif.extend_from_slice(&0x0005u16.to_le_bytes());
        exif.extend_from_slice(&1u16.to_le_bytes());
        exif.extend_from_slice(&5u32.to_le_bytes());
        exif.extend_from_slice(&alt_offset.to_le_bytes());
        exif.extend_from_slice(&0x0006u16.to_le_bytes());
        exif.extend_from_slice(&5u16.to_le_bytes());
        exif.extend_from_slice(&1u32.to_le_bytes());
        exif.extend_from_slice(&alt_rational.to_le_bytes());
        exif.extend_from_slice(&0u32.to_le_bytes());
        assert_eq!(exif.len(), 56);
        exif.extend_from_slice(&1500u32.to_le_bytes());
        exif.extend_from_slice(&10u32.to_le_bytes());
        assert_eq!(exif.len(), 64);
        exif.extend_from_slice(&[1, 0, 0, 0, 0]);
        let fields = parse_exif_block(&exif);
        assert!(fields.contains(&MetadataField {
            label: "Altitude".into(),
            value: "-150.0 m".into(),
        }));
    }

    #[test]
    fn keeps_gps_hemisphere_for_zero_coordinates_and_normalizes_negative_zero() {
        let gps_ifd = 26u32;
        let lat_data = 104u32;
        let lon_data = 128u32;
        let alt_data = 152u32;
        let mut exif = Vec::new();
        exif.extend_from_slice(b"II*\0");
        exif.extend_from_slice(&8u32.to_le_bytes());
        exif.extend_from_slice(&1u16.to_le_bytes());
        exif.extend_from_slice(&0x8825u16.to_le_bytes());
        exif.extend_from_slice(&4u16.to_le_bytes());
        exif.extend_from_slice(&1u32.to_le_bytes());
        exif.extend_from_slice(&gps_ifd.to_le_bytes());
        exif.extend_from_slice(&0u32.to_le_bytes());
        exif.extend_from_slice(&6u16.to_le_bytes());
        exif.extend_from_slice(&0x0001u16.to_le_bytes());
        exif.extend_from_slice(&2u16.to_le_bytes());
        exif.extend_from_slice(&2u32.to_le_bytes());
        exif.extend_from_slice(b"S\0\0\0");
        exif.extend_from_slice(&0x0002u16.to_le_bytes());
        exif.extend_from_slice(&5u16.to_le_bytes());
        exif.extend_from_slice(&3u32.to_le_bytes());
        exif.extend_from_slice(&lat_data.to_le_bytes());
        exif.extend_from_slice(&0x0003u16.to_le_bytes());
        exif.extend_from_slice(&2u16.to_le_bytes());
        exif.extend_from_slice(&2u32.to_le_bytes());
        exif.extend_from_slice(b"W\0\0\0");
        exif.extend_from_slice(&0x0004u16.to_le_bytes());
        exif.extend_from_slice(&5u16.to_le_bytes());
        exif.extend_from_slice(&3u32.to_le_bytes());
        exif.extend_from_slice(&lon_data.to_le_bytes());
        exif.extend_from_slice(&0x0005u16.to_le_bytes());
        exif.extend_from_slice(&1u16.to_le_bytes());
        exif.extend_from_slice(&1u32.to_le_bytes());
        exif.extend_from_slice(&[1, 0, 0, 0]);
        exif.extend_from_slice(&0x0006u16.to_le_bytes());
        exif.extend_from_slice(&5u16.to_le_bytes());
        exif.extend_from_slice(&1u32.to_le_bytes());
        exif.extend_from_slice(&alt_data.to_le_bytes());
        exif.extend_from_slice(&0u32.to_le_bytes());
        assert_eq!(exif.len(), lat_data as usize);
        for _ in 0..3 {
            exif.extend_from_slice(&0u32.to_le_bytes());
            exif.extend_from_slice(&1u32.to_le_bytes());
        }
        assert_eq!(exif.len(), lon_data as usize);
        for _ in 0..3 {
            exif.extend_from_slice(&0u32.to_le_bytes());
            exif.extend_from_slice(&1u32.to_le_bytes());
        }
        assert_eq!(exif.len(), alt_data as usize);
        exif.extend_from_slice(&0u32.to_le_bytes());
        exif.extend_from_slice(&1u32.to_le_bytes());
        let fields = parse_exif_block(&exif);
        assert!(fields.contains(&MetadataField {
            label: "GPS".into(),
            value: "0.0000° S, 0.0000° W".into(),
        }));
        assert!(fields.contains(&MetadataField {
            label: "Altitude".into(),
            value: "0.0 m".into(),
        }));
        assert!(!fields.iter().any(|field| field.value.contains("-0.0")));
    }
}
