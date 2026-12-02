/* Mobile menu: adds a ☰ button that drops down all page links on small screens. */
(function () {
  var nav = document.querySelector('nav');
  if (!nav) return;

  var links = [
    ['index.html', 'Home'],
    ['services.html', 'Services'],
    ['pricing.html', 'Pricing'],
    ['reviews.html', 'Reviews'],
    ['gallery.html', 'Ad Gallery'],
    ['try.html', 'Try It Yourself'],
    ['contact.html', 'Contact']
  ];
  var here = (location.pathname.split('/').pop() || 'index.html').toLowerCase();

  var btn = document.createElement('button');
  btn.className = 'menu-toggle';
  btn.setAttribute('aria-label', 'Open menu');
  btn.setAttribute('aria-expanded', 'false');
  btn.innerHTML = '<span></span><span></span><span></span>';

  var panel = document.createElement('div');
  panel.className = 'mobile-menu';
  var html = '';
  links.forEach(function (l) {
    html += '<a href="' + l[0] + '"' + (here === l[0] ? ' class="active"' : '') + '>' + l[1] + '</a>';
  });
  html += '<a href="#" data-book="client" class="mobile-menu-client">Existing Client</a>';
  html += '<a href="#" data-book="audit" class="btn-primary mobile-menu-cta">Book A Free Meeting</a>';
  panel.innerHTML = html;

  var right = nav.querySelector('.nav-right') || nav;
  right.appendChild(btn);
  nav.appendChild(panel);

  // apply booking links to the new menu buttons
  var BOOK = 'https://calendly.com/tjmarketingleads/1hour';
  panel.querySelectorAll('[data-book]').forEach(function (a) { a.href = BOOK; a.target = '_blank'; a.rel = 'noopener'; });

  function close() { nav.classList.remove('menu-open'); btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-label', 'Open menu'); }
  btn.addEventListener('click', function () {
    var open = nav.classList.toggle('menu-open');
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  });
  panel.addEventListener('click', function (e) { if (e.target.tagName === 'A') close(); });
  window.addEventListener('resize', function () { if (window.innerWidth > 860) close(); });
})();
