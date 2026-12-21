// The curl call that reaches another machine's kanban server, with no herdr
// import so node can test it. Copied into hd-inbox unchanged.

export function curlArgs(base, method, path, body, maxSeconds) {
  const args = ["-sS", "-X", method, "--max-time", String(maxSeconds), "-w", "\\n%{http_code}"];
  if (body !== undefined) {
    args.push("-H", "content-type: application/json", "--data-binary", JSON.stringify(body));
  }
  args.push(base + path);
  return args;
}

// Splits curl's output into the HTTP status and the response body. A non-zero
// exit code means the server on that machine isn't answering.
export function parseCurl(result, machine) {
  if (result.code !== 0) {
    throw { code: "offline", message: `The kanban server isn't running on ${machine}.` };
  }
  const at = result.stdout.lastIndexOf("\n");
  return { status: Number(result.stdout.slice(at + 1)), text: result.stdout.slice(0, at) };
}
