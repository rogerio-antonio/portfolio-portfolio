(function () {
  'use strict';

  var root = document.documentElement;

  function safeSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  // Alternar tema
  document.getElementById('theme-toggle').addEventListener('click', function () {
    var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    safeSet('theme', next);
  });

  // Animações de entrada ao rolar
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if ('IntersectionObserver' in window && !reduce) {
    var targets = document.querySelectorAll('.hero > *, .section > h2, .about-grid p, .timeline li, .steps li, .section-lead, .card, .company-grid > *, .pubs li, .contact p, .contact .cta');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { threshold: 0.12 });
    targets.forEach(function (el, i) {
      el.classList.add('reveal');
      el.style.setProperty('--d', (i % 4) * 0.08 + 's');
      io.observe(el);
    });
  }

  document.getElementById('year').textContent = new Date().getFullYear();
})();
