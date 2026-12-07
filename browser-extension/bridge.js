if (location.port === '4173' && location.pathname === '/') {
  window.addEventListener('message', async event => {
    const message = event.data;
    if (event.source !== window || event.origin !== location.origin ||
        message?.type !== 'affiliate-buyin-request' || typeof message.id !== 'string') return;

    let result;
    try {
      result = await chrome.runtime.sendMessage({ action: message.action, keyword: message.keyword, query: message.query });
    } catch {
      result = { error: '百应连接已失效，请刷新工作台页面后重试。' };
    }
    window.postMessage({ ...result, id: message.id, type: 'affiliate-buyin-response' }, location.origin);
  });
}
