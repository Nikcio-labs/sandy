//! Text normalization shared by the document parsers.

/// YAML allows a single U+FEFF at the start of a stream as an encoding
/// signature. `serde_yaml_ng` treats it as content, so every entry point that
/// accepts user-authored text (files, GitHub responses, editor drafts) drops
/// exactly one before parsing. It is not whitespace — `str::trim` leaves it
/// alone — so this must not be generalized into trimming, and a U+FEFF
/// anywhere else in a document stays content or an error.
pub(crate) fn without_stream_bom(text: &str) -> &str {
    text.strip_prefix('\u{feff}').unwrap_or(text)
}
