// Runs in an opaque sandbox with a clean URL and no document referrer.
(() => {
  const {counter} = document.currentScript.dataset;
  if (parent === window || location.pathname !== '/analytics-frame' ||
      location.href !== location.origin + '/analytics-frame' || document.referrer ||
      !/^[1-9]\d{0,14}$/.test(counter)) return;
  const parentOrigin = location.origin;
  const initOptions = {defer:true,clickmap:false,trackLinks:false,webvisor:false,trackHash:false,
    accurateTrackBounce:false,ecommerce:false,disableYtm:true,sendTitle:false};
  let started = false;
  function ym(){ if (ym.a.length < 256) ym.a.push(arguments); }
  ym.a = [];
  window.addEventListener('message', event => {
    if (event.source !== parent || event.origin !== parentOrigin || !Array.isArray(event.data)) return;
    const [command, options] = event.data;
    if (!started) {
      if (command !== 'init' || event.data.length !== 2 || !options ||
          typeof options !== 'object' || Object.keys(options).length !== Object.keys(initOptions).length ||
          !Object.entries(initOptions).every(([key,value]) => Object.hasOwn(options,key) && options[key] === value) ||
          location.href !== parentOrigin + '/analytics-frame') return;
      started = true;
      ym.l = Date.now();
      window.ym = ym;
      ym(Number(counter),'init',initOptions);
      const script = document.createElement('script');
      script.src = 'https://mc.yandex.ru/metrika/tag.js?id=' + counter;
      script.async = true;
      script.onerror = () => { ym.a.length = 0; if (window.ym === ym) window.ym = () => {}; };
      document.head.append(script);
      return;
    }
    if (command !== 'hit' && command !== 'reachGoal') return;
    try { window.ym(Number(counter), ...event.data); } catch {}
  });
  parent.postMessage('kadr-metrica-ready', parentOrigin);
})();
