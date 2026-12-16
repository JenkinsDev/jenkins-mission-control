export const MAX_SOCKET_BUFFERED = 4 * 1024 * 1024;

// Sends terminal chunks to one socket. Above `limit` buffered it pauses the
// stream, keeps sending whatever still arrives, and resumes below half.
export function createOutputGate({
  limit = MAX_SOCKET_BUFFERED,
  getBuffered,
  send,
  pause,
  resume,
}) {
  let paused = false;
  let closed = false;

  function check() {
    if (closed) return;
    const buffered = getBuffered();
    if (!paused && buffered > limit) {
      paused = true;
      try {
        pause();
      } catch {
        // The stream may already be gone.
      }
      return;
    }
    if (paused && buffered < limit / 2) {
      paused = false;
      try {
        resume();
      } catch {
        // The stream may already be gone.
      }
    }
  }

  function push(chunk) {
    if (closed) return false;
    let flushed = false;
    const done = () => {
      if (flushed) return;
      flushed = true;
      check();
    };
    try {
      send(chunk, done);
    } catch {
      done();
      return false;
    }
    check();
    return true;
  }

  function onDrain() {
    check();
  }

  function close() {
    closed = true;
  }

  return {
    push,
    onDrain,
    close,
    isPaused: () => paused,
  };
}
