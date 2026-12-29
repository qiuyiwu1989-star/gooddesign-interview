const { demo } = await fetch('api/config').then((r) => r.json());
window.interviewDemo = demo;
if (demo) {
  document.querySelector('.ttl b').textContent = '企业需求访谈 · 演示';
  document.querySelector('.say.d').textContent =
    '离线演示 · 这里使用固定示例，不会调用模型。输入一个问题，体验追问与报告。访谈仅保存在本机。';
  document.querySelector('#q').placeholder = '例如，换一批零件要停机半小时';
  document.body.classList.add('demo');
} else {
  document.querySelector('.say.d').textContent =
    '你好，我是小好。请介绍你的业务和难题。在线分析会使用百炼与好设计馆项目库，访谈记录保存在本机。请勿提交未经授权的资料。';
}
// ?touch=1 可强制触屏显示，?touch=0 保留原讲解员版。
const override = new URLSearchParams(location.search).get('touch');
const touch =
  override === '1' ||
  (override !== '0' && (navigator.maxTouchPoints > 0 || matchMedia('(any-pointer: coarse)').matches));
if (touch) await import('./touch.js');
else await import('./desktop.js');
