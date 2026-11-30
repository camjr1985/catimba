'use strict';
module.exports = function safariFixture() {
  const f = require('./news-fixtures.cjs'), data = f.payload();
  const editorial = { version: 1, updatedAt: data.updatedAt, items: data.items.map(item => ({ url: item.url, checkedAt: 'fixture de QA',
    paragraphs: [f.SUMMARY, 'Fixture de Safari remoto, sem notícia real ou alteração editorial.'] })) };
  return '<script>\n(' + function fixture(news, summaries) {
    const original = window.fetch.bind(window);
    window.fetch = function(input, init) {
      const url = new URL(typeof input === 'string' ? input : input.url, location.href);
      const value = /\/news-data\.json$/.test(url.pathname) ? news : /\/news-editorial-data\.json$/.test(url.pathname) ? summaries : undefined;
      if (value) return Promise.resolve(new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } }));
      if (url.origin !== location.origin) return Promise.reject(new TypeError('External fetch blocked by isolated Safari QA fixture'));
      return original(input, init);
    };
  }.toString() + ')(' + JSON.stringify(data) + ',' + JSON.stringify(editorial) + ');\n</script>\n';
};

