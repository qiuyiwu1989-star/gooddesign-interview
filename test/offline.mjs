// Only imported in test subprocesses. Never connect to an external service.
globalThis.fetch = async (url, opts) => {
  const body = JSON.parse(opts.body);
  if (
    process.env.INTERVIEW_MODE !== 'live' ||
    new URL(url).host !== 'fixture.cn-beijing.maas.aliyuncs.com' ||
    body.model !== 'deepseek-v4.1-flash-1017'
  )
    throw Error('unexpected service request');
  const args = { engagement: 'casual', intent: 'chitchat', reply: '请先说说想解决的企业难题。' };
  const delta = {
    tool_calls: [{ index: 0, function: { name: 'route_turn', arguments: JSON.stringify(args) } }],
  };
  return new Response('data: ' + JSON.stringify({ choices: [{ delta }] }) + '\n\ndata: [DONE]\n\n');
};
