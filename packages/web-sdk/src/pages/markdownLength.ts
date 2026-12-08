/**
 * Most characters a Markdown field holds: a long description; at worst 6 JSON bytes per character,
 * so one save still fits a screen run's 128 KiB of kept values.
 */
export const MAX_MARKDOWN_LENGTH = 20_000;
