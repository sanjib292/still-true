// Reads the text of a tool answer without assuming its shape.
// Handles MCP content parts, a bare string, or any other JSON value.
export function readAnswer(result) {
  if (result === undefined || result === null) return { text: '', isError: false };
  if (typeof result === 'string') return { text: result, isError: false };
  if (Array.isArray(result.content)) {
    const text = result.content
      .filter((part) => typeof part?.text === 'string')
      .map((part) => part.text)
      .join('\n');
    return { text, isError: result.isError === true };
  }
  return { text: JSON.stringify(result), isError: result.isError === true };
}
