import readline from 'node:readline'

/** Prompts on the terminal without echoing what is typed. */
export function promptHidden(question: string): Promise<string> {
  if (!process.stdin.isTTY) {
    return Promise.reject(new Error('No interactive terminal; supply the value through the environment instead'))
  }
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    const output = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WritableStream }
    let prompted = false
    output._writeToOutput = (s: string) => {
      // Show the question once, then hide every keystroke.
      if (!prompted) {
        output.output.write(s)
        prompted = true
      }
    }
    rl.question(question, (answer) => {
      rl.close()
      process.stdout.write('\n')
      resolve(answer)
    })
  })
}

export async function promptNewPassword(envValue: string | undefined): Promise<string> {
  if (envValue) return envValue
  const first = await promptHidden('New password: ')
  const second = await promptHidden('Repeat password: ')
  if (first !== second) throw new Error('Passwords do not match')
  return first
}

export function fail(err: unknown): never {
  console.error(err instanceof Error ? err.message : String(err))
  process.exit(1)
}
