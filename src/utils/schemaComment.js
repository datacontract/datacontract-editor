/**
 * The schema address a YAML document names in a comment, such as
 * `# yaml-language-server: $schema=https://...` or `# $schema: https://...`. Reads the comment the
 * way the YAML language server does: the first such comment line counts.
 * A relative address becomes a file address next to the document, as the server resolves it.
 * @param {string} yaml
 * @returns {string|null}
 */
export function schemaCommentUrl(yaml) {
  const comment = (yaml || '').match(/^[ \t]*(#\s+(?:yaml-language-server\s*:|\$schema:).*)$/m);
  const address = comment?.[1].match(/\$schema(?:=|:\s*)(\S+)/)?.[1];
  if (!address) return null;
  if (/^(file:|http)/.test(address)) return address;
  // An address that is still being typed may not be valid yet.
  return URL.canParse(address, 'file:///') ? new URL(address, 'file:///').href : null;
}
