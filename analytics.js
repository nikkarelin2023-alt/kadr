// Only static labels cross the provider boundary. Action objects stay in memory.
(() => {
  const { counter, environment } = document.currentScript.dataset;
  if (!/^[1-9]\d{0,14}$/.test(counter) || !['test','production'].includes(environment)) return;
  const titles = {discover:'Подбор', saved:'Хочу посмотреть', watched:'Просмотрено', search:'Поиск'};
  const goals = new Set(('quiz_started discovery_requested first_card_shown item_saved_discover item_saved_search ' +
    'save_undone auth_code_requested login_success signup_success auth_session_confirmed operation_failed').split(' '));
  const path = screen => '/app/' + screen;
  let previous, sessionPending = false, mode = 'unknown', attempt, quiz = false;
  const actions = new Map();
  let context = {};
  function referrer() {
    if (previous) return path(previous);
    try {
      const url = new URL(document.referrer);
      if (['https:', 'http:'].includes(url.protocol)) {
        if (url.origin !== location.origin) return url.origin;
        const screen = url.pathname.split('/').at(-1);
        if (url.pathname === path(screen) && Object.hasOwn(titles,screen)) return path(screen);
        if (['/','/index.html'].includes(url.pathname)) return path('discover');
      }
    } catch {}
    return '';
  }
  let transport = () => {};
  function send(...args) { try { transport(args); } catch {} }
  function fields(screen, source, auth_mode = mode) {
    return {schema_version:1, release:'0.2.0-analytics.1', environment, screen, auth_mode,
      ...(source ? {source} : {})};
  }
  function goal(name, data, operation, error) {
    if (!goals.has(name) || !Object.hasOwn(titles,data.screen) ||
        !(Object.hasOwn(titles,data.source) || data.source === 'account')) return;
    const params = fields(data.screen,data.source,data.auth_mode);
    if (operation) {
      params.operation = operation;
      params.error_class = error;
    }
    send('reachGoal',name,params);
  }
  function failure(operation, error, data) {
    if (!['save','undo','discovery','code','verify'].includes(operation)) return;
    const status = error?.status;
    const type = error === 'storage' ? 'storage' : status === 429 ? 'rate_limited' :
      [401,403].includes(status) ? 'unauthorized' : status >= 500 ? 'unavailable' :
      status >= 400 ? 'validation' : error instanceof TypeError ? 'network' : 'unknown';
    goal('operation_failed',data,operation,type);
  }
  function visible() {
    if (document.visibilityState !== 'visible') return;
    if (sessionPending) {
      sessionPending = false;
      goal('auth_session_confirmed',fields(page,'account'));
    }
    if (attempt && attempt.run === generation && page === 'discover' && started &&
        queue[index] && app.querySelector('.card')) {
      goal('first_card_shown',attempt.data);
      attempt = null;
    }
  }
  function confirmed(action, undo) {
    if (action.context !== context || (undo ? !action.saved || action.undone : action.saved)) return;
    if (undo) action.undone = true;
    else action.saved = true;
    goal(undo ? 'save_undone' : 'item_saved_' + action.data.source, action.data);
  }
  const metrics = {
    screen() {
      if (previous !== page && Object.hasOwn(titles,page)) {
        send('hit',path(page),{title:titles[page],referer:referrer(),params:fields(page)});
        previous = page;
      }
      visible();
    },
    quiz() {
      if (!quiz) goal('quiz_started',fields('discover','discover'));
      quiz = true;
    },
    resetQuiz() { quiz = false; },
    start(run) {
      quiz = false;
      attempt = {run,data:fields('discover','discover')};
      goal('discovery_requested',attempt.data);
    },
    capture(source) { return fields(page,source); },
    failure,
    session(user, verified) {
      if (user || verified || mode !== 'unknown') {
        context = {};
        actions.clear();
      }
      mode = user ? 'account' : 'guest';
      sessionPending = Boolean(user);
      if (verified) {
        goal('login_success',fields(verified.screen,'account'));
        if (verified.created === true) goal('signup_success',fields(verified.screen,'account'));
      }
      visible();
    },
    code(data) { goal('auth_code_requested',data); },
    save(id,source) {
      const action = {id,context,data:fields(source,source,account.user ? 'account' : mode === 'unknown' ? mode : 'guest')};
      actions.set(id,action);
      return action;
    },
    forget(id) { actions.delete(id); },
    undo(id,action) {
      if (!action || actions.get(id) !== action) return;
      action.undo = true;
      return action;
    },
    persisted(action) {
      if (!account.user) confirmed(action,action.undo);
      if ((!account.user || !action.saved && !action.pending) && action.undo) {
        if (actions.get(action.id) === action) actions.delete(action.id);
      }
    },
    // Capture identities before any batch awaits, including later chunks.
    snapshot(rows) {
      return rows.map(row => {
        const action = actions.get(row.id);
        const undo = row.status !== 'saved';
        if (!action || undo !== Boolean(action.undo) || action.saved && !undo ||
            !undo && account.baseline.get(row.id)?.status === 'saved') return;
        action.pending = true;
        return {action,undo};
      });
    },
    discard(entries) {
      for (const entry of entries) if (entry) entry.action.pending = false;
    },
    settle(entries, error) {
      for (const entry of entries) {
        if (!entry || entry.action.context !== context) continue;
        const {action,undo} = entry;
        action.pending = false;
        if (!error) confirmed(action,undo);
        else if (undo === Boolean(action.undo)) failure(undo?'undo':'save',error,action.data);
      }
    }
  };
  try {
    if (environment === 'test' && typeof window.ym === 'function') {
      transport = args => window.ym(Number(counter), ...args);
    } else {
      const frame = document.createElement('iframe');
      frame.hidden = true;
      frame.title = 'Метрика';
      frame.setAttribute('sandbox','allow-scripts');
      frame.referrerPolicy = 'no-referrer';
      frame.src = '/analytics-frame';
      const pending = [];
      transport = args => { if (pending.length < 256) pending.push(args); };
      function ready(event) {
        if (event.source !== frame.contentWindow || event.origin !== 'null' ||
            event.data !== 'kadr-metrica-ready') return;
        window.removeEventListener('message',ready);
        transport = args => frame.contentWindow.postMessage(args,'*');
        pending.splice(0).forEach(args => send(...args));
      }
      window.addEventListener('message',ready);
      document.body.append(frame);
    }
    send('init',{defer:true,clickmap:false,trackLinks:false,webvisor:false,trackHash:false,
      accurateTrackBounce:false,ecommerce:false,disableYtm:true,sendTitle:false});
    document.addEventListener('visibilitychange',visible);
    globalThis.kadrMetrics = metrics;
  } catch {}
})();
