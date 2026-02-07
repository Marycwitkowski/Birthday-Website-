/* RSVP form handler */
function handleRSVP(event) {
  event.preventDefault();
  var form = event.target;
  var confirmation = document.getElementById('confirmation');
  form.style.display = 'none';
  confirmation.hidden = false;
}

/* Subtle parallax on hero for mouse movement */
(function () {
  var hero = document.querySelector('.hero-content');
  if (!hero || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  document.querySelector('.hero').addEventListener('mousemove', function (e) {
    var rect = this.getBoundingClientRect();
    var x = (e.clientX - rect.left) / rect.width - 0.5;
    var y = (e.clientY - rect.top) / rect.height - 0.5;
    hero.style.transform =
      'translate(' + (x * 8) + 'px, ' + (y * 8) + 'px)';
  });
})();

/* Intersection Observer for fade-in on scroll */
(function () {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var sections = document.querySelectorAll('.transmission, .details, .expect, .rsvp');
  sections.forEach(function (s) {
    s.style.opacity = '0';
    s.style.transform = 'translateY(30px)';
    s.style.transition = 'opacity 0.8s ease, transform 0.8s ease';
  });

  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        entry.target.style.opacity = '1';
        entry.target.style.transform = 'translateY(0)';
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.15 });

  sections.forEach(function (s) { observer.observe(s); });
})();
