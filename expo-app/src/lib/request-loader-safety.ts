export async function runRequestLoader(
  task: () => Promise<void>,
  onError: (error: unknown) => void,
  onFinally: () => void,
): Promise<void> {
  try {
    await task();
  } catch (error) {
    onError(error);
  } finally {
    onFinally();
  }
}
export function isLatestRequestLoad(loadSequence: number, latestSequence: number): boolean {
  return loadSequence === latestSequence;
}
