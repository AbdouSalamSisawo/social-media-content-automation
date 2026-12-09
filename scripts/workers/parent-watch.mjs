// Exits this process when its parent (the iii engine) is gone.
//
// On Windows a terminated parent does not take its children with it, and the
// children keep the parent's inherited listening sockets open. Polling the
// parent pid is the portable way to notice.

export function exitWhenParentDies(intervalMs = 2000) {
  const parentPid = process.ppid
  const timer = setInterval(() => {
    try {
      // Signal 0 only checks that the process exists; it sends nothing.
      process.kill(parentPid, 0)
    } catch {
      console.error(`[worker] parent process ${parentPid} exited; shutting down`)
      process.exit(0)
    }
  }, intervalMs)
  timer.unref()
}
