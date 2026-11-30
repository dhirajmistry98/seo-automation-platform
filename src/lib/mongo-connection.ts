type Connectable = {
  connect(): Promise<unknown>;
  close(): Promise<unknown>;
};

/**
 * A reusable, lazy Promise interface for existing `await clientPromise` callers.
 * No client or socket is created until a caller awaits it. Concurrent callers
 * share one connection attempt; a failed attempt is closed and can be retried
 * by the next caller. Errors still reject the requesting operation.
 */
export function createMongoConnection<T extends Connectable>(createClient: () => T): Promise<T> {
  let connection: Promise<T> | undefined;

  function getConnection(): Promise<T> {
    if (!connection) {
      const attempt = Promise.resolve().then(async () => {
        const client = createClient();
        try {
          await client.connect();
          return client;
        } catch (error) {
          // Release the failed pool without replacing the original connection error.
          try { await client.close(); } catch { /* Preserve the original error. */ }
          throw error;
        }
      });
      const retryable = attempt.catch((error) => {
        if (connection === retryable) connection = undefined;
        throw error;
      });
      connection = retryable;
    }
    return connection;
  }

  return {
    then(onfulfilled, onrejected) { return getConnection().then(onfulfilled, onrejected); },
    catch(onrejected) { return getConnection().catch(onrejected); },
    finally(onfinally) { return getConnection().finally(onfinally); },
    [Symbol.toStringTag]: "Promise",
  };
}
