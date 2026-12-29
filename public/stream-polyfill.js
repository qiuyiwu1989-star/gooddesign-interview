// Safari 不支持 for await (… of response.body)（ReadableStream 没有异步迭代器），
// 这里补上；浏览器自带时不覆盖。Claude（好设计开发总管）2026-11-30
if (typeof ReadableStream !== 'undefined' && !ReadableStream.prototype[Symbol.asyncIterator]) {
  ReadableStream.prototype[Symbol.asyncIterator] = async function* () {
    const reader = this.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return;
        yield value;
      }
    } finally {
      reader.releaseLock();
    }
  };
}
