const menuButton = document.querySelector('.menu-toggle');
const navigation = document.querySelector('.main-nav');
const PORTAL_API_ENABLED = window.PORTAL_CONFIG?.USE_API === true;

if (menuButton && navigation) {
  menuButton.addEventListener('click', () => {
    const isOpen = navigation.classList.toggle('open');
    menuButton.setAttribute('aria-expanded', String(isOpen));
  });
  navigation.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => {
    navigation.classList.remove('open');
    menuButton.setAttribute('aria-expanded', 'false');
  }));
}

const year = document.querySelector('#year');
if (year) year.textContent = new Date().getFullYear();

// Reveal content once as it enters view. Content remains visible if the API,
// observer, or user motion preferences do not support the animation.
if ('IntersectionObserver' in window && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const revealItems = document.querySelectorAll('.job-search, .dashboard-option');
  const revealObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -36px 0px' });
  revealItems.forEach((item, index) => {
    item.classList.add('reveal-item');
    item.style.setProperty('--reveal-delay', `${Math.min(index % 6, 5) * 55}ms`);
    revealObserver.observe(item);
  });
}

const showAuthMessage = (message, kind = 'error') => {
  const target = document.querySelector('#auth-message');
  if (!target) return;
  target.textContent = message;
  target.className = `auth-notice visible ${kind}`;
};

const getSession = async () => {
  let response;
  try {
    response = await fetch('/api/auth/session', { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
  } catch (error) {
    if (error.name === 'TimeoutError') throw new Error('The portal server took too long to respond. Restart it with: python server.py');
    throw new Error('The portal server is not running. Start it with: python server.py');
  }
  if (!response.ok) throw new Error('Could not check your sign-in status.');
  return response.json();
};

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[character]));

const dashboardMessage = (message, kind = 'error') => {
  const target = document.querySelector('#dashboard-message');
  target.replaceChildren(document.createTextNode(message + ' '));
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'small-button';
  retry.textContent = 'Retry';
  retry.addEventListener('click', () => window.location.reload());
  target.append(retry);
  target.className = `auth-notice visible ${kind} dashboard-error`;
};

const requestJson = async (url, options = {}) => {
  if (!PORTAL_API_ENABLED) throw new Error('This action requires the API server.');
  let response;
  try {
    response = await fetch(url, {
      ...options,
      signal: options.signal || AbortSignal.timeout(10000),
      headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers }
    });
  } catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      throw new Error('The server took too long to respond. Check that python server.py is still running, then retry.');
    }
    throw new Error('The portal server stopped responding. Restart it with: python server.py');
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'The request could not be completed.');
  return result;
};

let activeSession = null;

const animateNumber = (element, target, suffix = '') => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    element.textContent = `${target.toLocaleString()}${suffix}`;
    return;
  }
  const started = performance.now();
  const duration = 1500;
  const frame = (now) => {
    const progress = Math.min((now - started) / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    element.textContent = `${Math.round(target * eased).toLocaleString()}${suffix}`;
    if (progress < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
};

const renderPromotionalStats = () => {
  const stats = [
    ['jobs', 1000, 'Sample Roles'],
    ['companies', 1200, 'Sample Companies'],
    ['applications', 1400, 'Sample Applications']
  ];
  const container = document.querySelector('.hero-stats');
  container?.setAttribute('aria-label', 'Illustrative promotional figures');
  stats.forEach(([key, value, label]) => {
    const number = container?.querySelector(`[data-stat="${key}"]`);
    if (!number) return;
    number.setAttribute('aria-label', `${value.toLocaleString()}+`);
    number.dataset.target = String(value);
    number.parentElement.querySelector('span').textContent = label;
    animateNumber(number, value, '+');
  });
};

let publicJobs = [];
let publicJobsPage = 0;
let showAllPublicJobs = false;
const readDemoJobIds = (key) => {
  try {
    const stored = JSON.parse(window.localStorage.getItem(key) || '[]');
    return new Set(Array.isArray(stored) ? stored.map(String) : []);
  } catch {
    return new Set();
  }
};
const demoAppliedJobIds = readDemoJobIds('saniya_demo_applied_jobs_v1');
const demoSavedJobIds = readDemoJobIds('saniya_demo_saved_jobs_v1');
const persistDemoJobIds = (key, ids) => {
  try { window.localStorage.setItem(key, JSON.stringify([...ids])); } catch { /* Keep this session working if storage is unavailable. */ }
};

const publicJobsPerPage = () => window.matchMedia('(min-width: 1001px)').matches ? 3
  : window.matchMedia('(min-width: 651px)').matches ? 2 : 1;

const updatePublicJobsCarousel = () => {
  const container = document.querySelector('#public-job-list');
  const track = container?.querySelector('.job-track');
  if (!track) return;
  const pageSize = publicJobsPerPage();
  const maxPage = Math.max(0, Math.ceil(publicJobs.length / pageSize) - 1);
  publicJobsPage = Math.min(publicJobsPage, maxPage);
  track.style.transform = showAllPublicJobs ? 'none' : `translateX(-${publicJobsPage * 100}%)`;
  container.classList.toggle('show-all-jobs', showAllPublicJobs);
  const previous = container.querySelector('[data-jobs-previous]');
  const next = container.querySelector('[data-jobs-next]');
  const viewAll = container.querySelector('[data-jobs-view-all]');
  const count = container.querySelector('.job-carousel-count');
  previous.disabled = showAllPublicJobs || publicJobsPage === 0;
  next.disabled = showAllPublicJobs || publicJobsPage >= maxPage;
  previous.hidden = showAllPublicJobs || publicJobs.length <= pageSize;
  next.hidden = showAllPublicJobs || publicJobs.length <= pageSize;
  viewAll.hidden = publicJobs.length <= pageSize;
  viewAll.textContent = showAllPublicJobs ? 'Show featured jobs' : 'View all jobs';
  if (showAllPublicJobs) count.textContent = `${publicJobs.length} opportunities`;
  else {
    const first = publicJobs.length ? publicJobsPage * pageSize + 1 : 0;
    count.textContent = `${first}–${Math.min((publicJobsPage + 1) * pageSize, publicJobs.length)} of ${publicJobs.length} opportunities`;
  }
};

const renderPublicJobs = (jobs) => {
  const container = document.querySelector('#public-job-list');
  if (!container) return;
  publicJobs = jobs;
  publicJobsPage = 0;
  showAllPublicJobs = false;
  if (!jobs.length) {
    container.innerHTML = '<p class="dashboard-empty">No open roles match these filters. Try a broader search.</p>';
    return;
  }
  container.innerHTML = `<div class="job-carousel-toolbar">
    <p class="job-carousel-count" aria-live="polite"></p>
    <div class="job-carousel-actions">
      <button class="carousel-arrow" type="button" data-jobs-previous aria-label="Show previous jobs" title="Previous jobs"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"></path></svg></button>
      <button class="carousel-arrow" type="button" data-jobs-next aria-label="Show next jobs" title="Next jobs"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"></path></svg></button>
      <button class="view-all-jobs" type="button" data-jobs-view-all></button>
    </div>
  </div><div class="job-viewport"><div class="job-track">${jobs.map((job) => {
    const isApplied = !PORTAL_API_ENABLED && demoAppliedJobIds.has(String(job.id));
    const isSaved = !PORTAL_API_ENABLED && demoSavedJobIds.has(String(job.id));
    return `<article class="job-card">
    <div class="job-top"><div class="company-mark company-blue">${escapeHtml(job.company.slice(0, 1).toUpperCase())}</div><span class="job-type">${escapeHtml(job.employment_type || 'Full-time')}</span></div>
    <h3>${escapeHtml(job.title)}</h3><p class="company-name">${escapeHtml(job.company)}</p>
    <div class="job-meta"><span>⌖ ${escapeHtml(job.location)}</span><span>${escapeHtml(job.category)}</span><span>${escapeHtml(job.experience_level || 'Experience not specified')}</span></div>
    <div class="job-salary">${escapeHtml(job.salary || 'Salary not specified')}${job.is_demo ? '<span class="sample-badge">SAMPLE LISTING</span>' : ''}</div>
    <p class="public-job-description">${escapeHtml(job.description || '')}</p>
    ${job.skills ? `<p class="job-skills"><span>Skills</span> ${escapeHtml(job.skills)}</p>` : ''}
    <details class="job-details"><summary>View responsibilities &amp; qualifications</summary><div><strong>Responsibilities</strong><p>${escapeHtml(job.responsibilities || job.description || 'See role description.')}</p><strong>Qualifications</strong><p>${escapeHtml(job.qualifications || 'See role description for qualifications.')}</p></div></details>
    <div class="public-job-actions"><button class="button button-primary" data-public-apply="${escapeHtml(job.id)}" type="button" ${isApplied ? 'aria-pressed="true" disabled' : ''}>${isApplied ? 'Applied' : 'Apply <span>→</span>'}</button><button class="small-button" data-public-save="${escapeHtml(job.id)}" type="button" aria-label="${isSaved ? 'Remove saved job' : 'Save'} ${escapeHtml(job.title)}" aria-pressed="${isSaved}">${isSaved ? '♥ Saved' : '♡ Save'}</button><button class="small-button" data-report-job="${escapeHtml(job.id)}" type="button">Report</button></div>
  </article>`;
  }).join('')}</div></div>`;
  updatePublicJobsCarousel();
};

document.querySelector('#public-job-list')?.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const pageSize = publicJobsPerPage();
  if (button.hasAttribute('data-jobs-previous')) publicJobsPage = Math.max(0, publicJobsPage - 1);
  else if (button.hasAttribute('data-jobs-next')) publicJobsPage = Math.min(Math.ceil(publicJobs.length / pageSize) - 1, publicJobsPage + 1);
  else if (button.hasAttribute('data-jobs-view-all')) {
    showAllPublicJobs = !showAllPublicJobs;
    publicJobsPage = 0;
  } else return;
  updatePublicJobsCarousel();
});

window.addEventListener('resize', () => {
  if (document.querySelector('#public-job-list .job-track')) updatePublicJobsCarousel();
});

const companyLogo = (name, official = true) => {
  if (official && name === 'Infosys') return 'https://www.infosys.com/content/dam/infosys-web/en/global-resource/media-resources/2026/infosys-logo-svg.svg';
  const words = name.replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  const monogram = words.length > 1
    ? `${words[0][0]}${words[1][0]}`
    : words[0].slice(0, 2);
  let hash = 0;
  for (const character of name) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  const palettes = [
    ['#173B42', '#4F8A78', '#DDECE4'], ['#49345C', '#9877AE', '#EEE5F2'],
    ['#284A70', '#6C98BF', '#E2EDF5'], ['#76502D', '#C49A61', '#F3E9D7'],
    ['#3B5541', '#85A17B', '#E6EEE1'], ['#68434B', '#B47B7D', '#F3E4E3'],
    ['#3E5263', '#7798A7', '#E4EDF0'], ['#66552E', '#B9A05A', '#F1EBD7']
  ];
  const [ink, accent, paper] = palettes[hash % palettes.length];
  const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="2" y="2" width="60" height="60" rx="17" fill="${paper}"/><path d="M32 9 54 22v20L32 55 10 42V22z" fill="none" stroke="${accent}" stroke-width="2.5"/><circle cx="32" cy="32" r="16" fill="${ink}"/><text x="32" y="37" text-anchor="middle" font-family="Arial,sans-serif" font-size="13" font-weight="700" letter-spacing=".5" fill="#fff">${escapeHtml(monogram.toUpperCase())}</text><circle cx="49" cy="15" r="3" fill="${accent}"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(icon)}`;
};

const renderCompanyBelts = (companies) => {
  const container = document.querySelector('#company-list');
  if (!companies.length) {
    container.className = 'company-grid';
    container.innerHTML = '<p class="dashboard-empty">Company profiles will appear here when employers publish roles.</p>';
    return;
  }
  const cardMarkup = (company) => `<article class="company-tile"><span class="company-mark company-purple"><img src="${companyLogo(company.company)}" alt="${escapeHtml(company.company)} logo" loading="lazy" decoding="async"${company.company === 'Infosys' ? ` onerror="this.onerror=null;this.src='${companyLogo(company.company, false)}'"` : ''}></span><strong>${escapeHtml(company.company)}</strong><small>${company.openings} open ${company.openings === 1 ? 'role' : 'roles'}</small></article>`;
  const columns = [[], []];
  companies.forEach((company, index) => columns[index % 2].push(company));
  container.className = 'company-grid company-belt-grid';
  container.innerHTML = columns.map((items, index) => {
    const cards = items.map(cardMarkup).join('');
    const direction = index === 0 ? 'up' : 'down';
    return `<div class="company-belt-column"><div class="company-belt-track belt-${direction}"><div class="company-belt-group">${cards}</div><div class="company-belt-group" aria-hidden="true">${cards}</div></div></div>`;
  }).join('');
  fitCompanyBeltGroups();
};

const fitCompanyBeltGroups = () => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelectorAll('.company-belt-column').forEach((column) => {
    const group = column.querySelector('.company-belt-group:not([aria-hidden])');
    const duplicate = column.querySelector('.company-belt-group[aria-hidden="true"]');
    if (!group || !duplicate || !group.children.length) return;
    const originals = [...group.children].filter((card) => !card.hasAttribute('data-belt-fill'));
    if (!originals.length) return;
    let index = 0;
    while (group.scrollHeight < column.clientHeight + originals[0].offsetHeight) {
      const filler = originals[index % originals.length].cloneNode(true);
      filler.setAttribute('aria-hidden', 'true');
      filler.dataset.beltFill = 'true';
      group.append(filler);
      index += 1;
    }
    duplicate.innerHTML = group.innerHTML;
  });
};

window.addEventListener('resize', () => {
  window.requestAnimationFrame(fitCompanyBeltGroups);
});

const renderStaticPublicDirectory = (companies, categories, stats) => {
  const statsContainer = document.querySelector('.hero-stats');
  statsContainer?.setAttribute('aria-label', 'Illustrative promotional figures');
  const companiesKicker = document.querySelector('.directory-section .section-kicker');
  if (companiesKicker) companiesKicker.textContent = 'COMPANIES IN SAMPLE LISTINGS';

  renderCompanyBelts(companies);

  const categorySelect = document.querySelector('#job-category');
  categorySelect.querySelectorAll('option:not(:first-child)').forEach((option) => option.remove());
  categorySelect.insertAdjacentHTML('beforeend', categories.map((item) => `<option value="${escapeHtml(item.category)}">${escapeHtml(item.category)} (${item.openings})</option>`).join(''));
  document.querySelector('#category-list').innerHTML = categories.length
    ? categories.map((item) => `<button class="category-chip" type="button" data-category="${escapeHtml(item.category)}"><span>${escapeHtml(item.category)}</span><small>${item.openings} ${item.openings === 1 ? 'opening' : 'openings'}</small><b>&#8599;</b></button>`).join('')
    : '<p class="dashboard-empty">Categories will appear as jobs are published.</p>';
  renderPromotionalStats();
};

const loadPublicContent = async () => {
  const jobsContainer = document.querySelector('#public-job-list');
  if (!jobsContainer) return;
  if (!PORTAL_API_ENABLED) {
    const seed = window.PORTAL_SEED_DATA;
    if (!seed) {
      jobsContainer.innerHTML = '<p class="dashboard-empty">Sample listings could not be loaded. Please refresh the page.</p>';
      return;
    }
    renderPublicJobs(seed.jobs);
    renderStaticPublicDirectory(seed.companies, seed.categories, seed.stats);
    return;
  }
  try {
    const [jobsResult, companiesResult, categoriesResult, stats] = await Promise.all([
      requestJson('/api/jobs'), requestJson('/api/companies'), requestJson('/api/categories'), requestJson('/api/stats')
    ]);
    const companiesKicker = document.querySelector('.directory-section .section-kicker');
    if (companiesKicker) companiesKicker.textContent = 'COMPANIES HIRING';
    renderPublicJobs(jobsResult.jobs);
    renderCompanyBelts(companiesResult.companies);
    const category = document.querySelector('#job-category');
    category.insertAdjacentHTML('beforeend', categoriesResult.categories.map((item) => `<option value="${escapeHtml(item.category)}">${escapeHtml(item.category)} (${item.openings})</option>`).join(''));
    document.querySelector('#category-list').innerHTML = categoriesResult.categories.length
      ? categoriesResult.categories.map((item) => `<button class="category-chip" type="button" data-category="${escapeHtml(item.category)}"><span>${escapeHtml(item.category)}</span><small>${item.openings} ${item.openings === 1 ? 'opening' : 'openings'}</small><b>↗</b></button>`).join('')
      : '<p class="dashboard-empty">Categories will appear as jobs are published.</p>';
    renderPromotionalStats();
  } catch (error) {
    jobsContainer.innerHTML = `<p class="dashboard-empty">${escapeHtml(error.message)} <button class="small-button" data-retry-jobs type="button">Retry</button></p>`;
  }
};

const searchSeedJobs = (form) => {
  const filters = Object.fromEntries(new FormData(form));
  const term = (filters.q || '').trim().toLowerCase();
  const location = (filters.location || '').trim().toLowerCase();
  const skills = (filters.skills || '').trim().toLowerCase();
  const results = window.PORTAL_SEED_DATA.jobs.filter((job) => {
    const searchable = `${job.title} ${job.company} ${job.skills} ${job.location} ${job.description}`.toLowerCase();
    if (term && !searchable.includes(term)) return false;
    if (location && !job.location.toLowerCase().includes(location)) return false;
    if (skills && !job.skills.toLowerCase().includes(skills)) return false;
    if (filters.type && job.employment_type.toLowerCase() !== filters.type.toLowerCase()) return false;
    if (filters.experience && job.experience_level.toLowerCase() !== filters.experience.toLowerCase()) return false;
    if (filters.category && job.category.toLowerCase() !== filters.category.toLowerCase()) return false;
    if (filters.minSalary && job.salary_max < Number(filters.minSalary) * 100000) return false;
    if (filters.maxSalary && job.salary_min > Number(filters.maxSalary) * 100000) return false;
    if (filters.remote && !job.remote) return false;
    return true;
  });
  renderPublicJobs(results);
  document.querySelector('#job-search-status').textContent = `${results.length} ${results.length === 1 ? 'sample role' : 'sample roles'} found.`;
};

const publicSearch = async (form) => {
  if (!PORTAL_API_ENABLED) return searchSeedJobs(form);
  const query = new URLSearchParams(new FormData(form));
  const status = document.querySelector('#job-search-status');
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  status.textContent = 'Searching current roles…';
  try {
    const result = await requestJson(`/api/jobs?${query.toString()}`);
    renderPublicJobs(result.jobs);
    status.textContent = `${result.jobs.length} ${result.jobs.length === 1 ? 'role' : 'roles'} found.`;
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
};

document.querySelector('#job-search')?.addEventListener('submit', (event) => {
  event.preventDefault();
  publicSearch(event.currentTarget);
});
document.querySelector('#job-search')?.addEventListener('reset', () => {
  window.setTimeout(() => publicSearch(document.querySelector('#job-search')), 0);
});

document.querySelector('#category-list')?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-category]');
  if (!button) return;
  const select = document.querySelector('#job-category');
  select.value = button.dataset.category;
  document.querySelector('#job-search').requestSubmit();
  document.querySelector('#jobs').scrollIntoView({ behavior: 'smooth' });
});

document.querySelector('#public-job-list')?.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-public-apply], [data-public-save], [data-report-job], [data-retry-jobs]');
  if (!button) return;
  if (button.hasAttribute('data-retry-jobs')) return loadPublicContent();
  if (!PORTAL_API_ENABLED) {
    if (button.dataset.publicApply) {
      const jobId = String(button.dataset.publicApply);
      if (demoAppliedJobIds.has(jobId)) return;
      demoAppliedJobIds.add(jobId);
      persistDemoJobIds('saniya_demo_applied_jobs_v1', demoAppliedJobIds);
      button.textContent = 'Applied';
      button.disabled = true;
      button.setAttribute('aria-pressed', 'true');
      document.querySelector('#job-search-status').textContent = 'Application saved in this browser for the sample listing. It was not sent to an employer.';
      return;
    }
    if (button.dataset.publicSave) {
      const jobId = String(button.dataset.publicSave);
      const isSaved = demoSavedJobIds.has(jobId);
      if (isSaved) demoSavedJobIds.delete(jobId);
      else demoSavedJobIds.add(jobId);
      persistDemoJobIds('saniya_demo_saved_jobs_v1', demoSavedJobIds);
      button.textContent = isSaved ? '♡ Save' : '♥ Saved';
      button.setAttribute('aria-pressed', String(!isSaved));
      button.setAttribute('aria-label', `${isSaved ? 'Save' : 'Remove saved job'} ${button.closest('.job-card').querySelector('h3').textContent}`);
      document.querySelector('#job-search-status').textContent = isSaved
        ? 'Job removed from your saved sample listings.'
        : 'Job saved in this browser.';
      return;
    }
    document.querySelector('#job-search-status').textContent = 'Applications, saved jobs, and reports require the API server.';
    return;
  }
  if (!activeSession?.authenticated) return window.location.assign('/login.html');
  if (activeSession.user.role !== 'seeker') {
    document.querySelector('#job-search-status').textContent = 'Employer and admin accounts cannot apply to jobs.';
    return;
  }
  button.disabled = true;
  try {
    if (button.dataset.reportJob) {
      const reason = window.prompt('Tell the portal team what seems wrong with this listing (8–500 characters).');
      if (reason === null) { button.disabled = false; return; }
      await requestJson('/api/reports', { method: 'POST', body: JSON.stringify({ jobId: button.dataset.reportJob, reason }) });
      document.querySelector('#job-search-status').textContent = 'Thank you. Your report was sent for review.';
    } else if (button.dataset.publicApply) {
      await requestJson('/api/applications', { method: 'POST', body: JSON.stringify({ jobId: button.dataset.publicApply }) });
      document.querySelector('#job-search-status').textContent = 'Application submitted. You can track it from your dashboard.';
      button.textContent = 'Applied';
    } else {
      await requestJson('/api/saved-jobs', { method: 'POST', body: JSON.stringify({ jobId: button.dataset.publicSave }) });
      button.textContent = 'Saved';
    }
  } catch (error) {
    document.querySelector('#job-search-status').textContent = error.message;
    button.disabled = false;
  }
});

const glassTiltSelector = '.feature-card, .job-card, .company-tile, .dashboard-option, .dashboard-card, .admin-metrics > article, .dashboard-row, .art-card, .hero-stats > div';
const supportsGlassTilt = window.matchMedia('(hover: hover) and (pointer: fine)');
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

document.querySelector('#hero-art')?.addEventListener('pointermove', (event) => {
  if (event.pointerType !== 'mouse' || !supportsGlassTilt.matches || prefersReducedMotion.matches) return;
  const bounds = event.currentTarget.getBoundingClientRect();
  const x = (event.clientX - bounds.left) / bounds.width - .5;
  const y = (event.clientY - bounds.top) / bounds.height - .5;
  event.currentTarget.style.setProperty('--pointer-x', `${x * 7}deg`);
  event.currentTarget.style.setProperty('--pointer-y', `${y * -7}deg`);
});
document.querySelector('#hero-art')?.addEventListener('pointerleave', (event) => {
  event.currentTarget.style.setProperty('--pointer-x', '0deg');
  event.currentTarget.style.setProperty('--pointer-y', '0deg');
});

const resetGlassTilt = (card) => {
  card.style.removeProperty('--glass-tilt-x');
  card.style.removeProperty('--glass-tilt-y');
  card.classList.remove('glass-tilt-active');
};

document.addEventListener('pointermove', (event) => {
  if (event.pointerType !== 'mouse' || !supportsGlassTilt.matches || prefersReducedMotion.matches) return;
  const card = event.target.closest?.(glassTiltSelector);
  if (!card) return;

  const bounds = card.getBoundingClientRect();
  const x = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
  const y = Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height));
  card.style.setProperty('--glass-tilt-x', `${(0.5 - y) * 4}deg`);
  card.style.setProperty('--glass-tilt-y', `${(x - 0.5) * 5}deg`);
  card.classList.add('glass-tilt-active');
});

document.addEventListener('pointerout', (event) => {
  const card = event.target.closest?.(glassTiltSelector);
  if (!card || (event.relatedTarget instanceof Node && card.contains(event.relatedTarget))) return;
  resetGlassTilt(card);
});

prefersReducedMotion.addEventListener?.('change', (event) => {
  if (!event.matches) return;
  document.querySelectorAll('.glass-tilt-active').forEach(resetGlassTilt);
  const heroArt = document.querySelector('#hero-art');
  heroArt?.style.setProperty('--pointer-x', '0deg');
  heroArt?.style.setProperty('--pointer-y', '0deg');
});

const initializeDashboard = async (session) => {
  const [jobsResult, applicationsResult, savedResult] = await Promise.all([
    requestJson('/api/jobs'), requestJson('/api/applications'), requestJson('/api/saved-jobs')
  ]);
  const jobs = jobsResult.jobs;
  const applications = applicationsResult.applications;
  const savedJobs = savedResult.savedJobs;
  const appliedIds = new Set(applications.map((application) => application.job_id));
  const savedIds = new Set(savedJobs.map((saved) => saved.job_id));
  document.querySelector('#application-count').textContent = applications.length;
  document.querySelector('#saved-count').textContent = savedJobs.length;

  document.querySelector('#job-list').innerHTML = jobs.map((job) => `
    <article class="dashboard-row"><span class="company-mark company-blue">${escapeHtml(job.company[0])}</span>
      <div class="dashboard-row-copy"><strong>${escapeHtml(job.title)}</strong><span>${escapeHtml(job.company)} · ${escapeHtml(job.location)}</span></div>
      <div class="dashboard-row-actions">${appliedIds.has(job.id)
        ? '<span class="job-type">APPLIED</span>'
        : `<button class="small-button" type="button" data-apply="${escapeHtml(job.id)}">Apply</button>`}
        ${savedIds.has(job.id)
        ? '<span class="job-type">SAVED</span>'
        : `<button class="small-button" type="button" data-save="${escapeHtml(job.id)}">Save</button>`}
      </div></article>`).join('') || '<p class="dashboard-empty">No job listings are available right now.</p>';

  document.querySelector('#application-list').innerHTML = applications.map((application) => `
    <article class="dashboard-row"><span class="company-mark company-purple">${escapeHtml(application.job.company[0])}</span>
      <div class="dashboard-row-copy"><strong>${escapeHtml(application.job.title)}</strong><span>${escapeHtml(application.job.company)} · Applied ${new Date(application.created_at * 1000).toLocaleDateString()}</span></div>
      <span class="job-type">${escapeHtml(application.status.toUpperCase())}</span>
      <button class="small-button danger" type="button" data-withdraw="${application.id}">Withdraw</button></article>`).join('')
    || '<p class="dashboard-empty">You haven’t applied to any roles yet. Explore the job listings above to get started.</p>';

  document.querySelector('#saved-list').innerHTML = savedJobs.map((saved) => `
    <article class="dashboard-row"><span class="company-mark company-orange">${escapeHtml(saved.job.company[0])}</span>
      <div class="dashboard-row-copy"><strong>${escapeHtml(saved.job.title)}</strong><span>${escapeHtml(saved.job.company)} · ${escapeHtml(saved.job.location)}</span></div>
      <div class="dashboard-row-actions"><button class="small-button" type="button" data-apply="${escapeHtml(saved.job_id)}">Apply</button><button class="small-button danger" type="button" data-unsave="${escapeHtml(saved.job_id)}">Remove</button></div></article>`).join('')
    || '<p class="dashboard-empty">Save roles that interest you and they’ll appear here.</p>';

  const profile = await requestJson('/api/profile');
  document.querySelector('#profile-name').value = profile.name || session.user.name;
  document.querySelector('#profile-email').value = profile.email || session.user.email;
  document.querySelector('#profile-bio').value = profile.bio || '';
  document.querySelector('#profile-skills').value = profile.skills || '';
  document.querySelector('#profile-phone').value = profile.phone || '';
  document.querySelector('#resume-download').hidden = !profile.resumeName;
  if (profile.resumeName) document.querySelector('#resume-download').textContent = `Download ${profile.resumeName} ↗`;
  document.querySelector('#dashboard-name').textContent = profile.name || session.user.name;
  document.querySelector('#dashboard-user').textContent = profile.name || session.user.name;
  const skillTerms = (profile.skills || '').split(/[,\s]+/).map((skill) => skill.trim().toLowerCase()).filter((skill) => skill.length > 2);
  const recommendations = jobs.map((job) => ({ job, score: skillTerms.filter((skill) => `${job.title} ${job.category} ${job.skills}`.toLowerCase().includes(skill)).length }))
    .filter((item) => item.score > 0 && !appliedIds.has(item.job.id)).sort((a, b) => b.score - a.score).slice(0, 5);
  document.querySelector('#recommendation-list').innerHTML = recommendations.map(({ job }) => `<article class="dashboard-row"><span class="company-mark company-purple">${escapeHtml(job.company[0])}</span><div class="dashboard-row-copy"><strong>${escapeHtml(job.title)}</strong><span>${escapeHtml(job.company)} · ${escapeHtml(job.location)} · ${escapeHtml(job.skills)}</span></div><button class="small-button" type="button" data-recommend-apply="${escapeHtml(job.id)}">Explore &amp; apply</button></article>`).join('') || '<p class="dashboard-empty">Add skills to your profile to see roles matched to your interests.</p>';
  const notificationResult = await requestJson('/api/notifications');
  document.querySelector('#notification-list').innerHTML = notificationResult.notifications.map((item) => `<article class="dashboard-row"><div class="dashboard-row-copy"><strong>${escapeHtml(item.message)}</strong><span>${new Date(item.created_at * 1000).toLocaleString()}</span></div><span class="job-type">${item.read_at ? 'READ' : 'NEW'}</span></article>`).join('') || '<p class="dashboard-empty">Application updates from employers will appear here.</p>';

  const sendAction = async (button, path, method, body) => {
    button.disabled = true;
    try {
      await requestJson(path, { method, body: body ? JSON.stringify(body) : undefined });
      window.location.reload();
    } catch (error) {
      dashboardMessage(error.message);
      button.disabled = false;
    }
  };
  document.querySelector('#job-list').addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.apply) sendAction(button, '/api/applications', 'POST', { jobId: button.dataset.apply });
    if (button.dataset.save) sendAction(button, '/api/saved-jobs', 'POST', { jobId: button.dataset.save });
  });
  document.querySelector('#recommendation-list').addEventListener('click', (event) => {
    const button = event.target.closest('[data-recommend-apply]');
    if (button) sendAction(button, '/api/applications', 'POST', { jobId: button.dataset.recommendApply });
  });
  document.querySelector('#application-list').addEventListener('click', (event) => {
    const button = event.target.closest('[data-withdraw]');
    if (button) sendAction(button, `/api/applications/${button.dataset.withdraw}`, 'DELETE');
  });
  document.querySelector('#saved-list').addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.apply) sendAction(button, '/api/applications', 'POST', { jobId: button.dataset.apply });
    if (button.dataset.unsave) sendAction(button, `/api/saved-jobs/${encodeURIComponent(button.dataset.unsave)}`, 'DELETE');
  });

  document.querySelector('#profile-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = event.currentTarget.querySelector('[type="submit"]');
    const status = document.querySelector('#profile-status');
    button.disabled = true;
    status.textContent = '';
    try {
      const updated = await requestJson('/api/profile', { method: 'PUT', body: JSON.stringify({
        name: document.querySelector('#profile-name').value,
        bio: document.querySelector('#profile-bio').value,
        skills: document.querySelector('#profile-skills').value,
        phone: document.querySelector('#profile-phone').value
      }) });
      document.querySelector('#dashboard-name').textContent = updated.name;
      document.querySelector('#dashboard-user').textContent = updated.name;
      status.textContent = 'Profile saved.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });

  document.querySelector('#resume-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const file = document.querySelector('#resume-file').files[0];
    const status = document.querySelector('#resume-status');
    if (!file) return;
    if (file.size > 5 * 1024 * 1024 || (file.type && file.type !== 'application/pdf') || !file.name.toLowerCase().endsWith('.pdf')) {
      status.textContent = 'Choose a PDF file smaller than 5 MB.';
      return;
    }
    status.textContent = 'Uploading…';
    try {
      const content = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = () => reject(new Error('The selected file could not be read.'));
        reader.readAsDataURL(file);
      });
      const uploaded = await requestJson('/api/resume', { method: 'POST', body: JSON.stringify({ filename: file.name, content }) });
      status.textContent = `${uploaded.resumeName} uploaded.`;
      const download = document.querySelector('#resume-download');
      download.hidden = false;
      download.textContent = `Download ${uploaded.resumeName} ↗`;
      form.reset();
    } catch (error) { status.textContent = error.message; }
  });
};

if (PORTAL_API_ENABLED && (document.querySelector('[data-auth-form]') || document.body.hasAttribute('data-dashboard') || document.querySelector('#dashboard-link'))) {
  getSession().then((session) => {
    activeSession = session;
    if (document.querySelector('[data-auth-form]') && session.authenticated) {
      window.location.replace(session.dashboard || '/dashboard.html');
      return;
    }
    if (document.body.hasAttribute('data-dashboard')) {
      if (!session.authenticated) {
        window.location.replace('/login.html');
        return;
      }
      document.querySelector('#dashboard-name').textContent = session.user.name;
      document.querySelector('#dashboard-email').textContent = session.user.email;
      document.querySelector('#dashboard-user').textContent = session.user.name;
      initializeDashboard(session).catch((error) => {
        const message = error.message || 'Dashboard data could not be loaded.';
        ['job-list', 'application-list', 'saved-list'].forEach((id) => {
          const list = document.getElementById(id);
          if (list) list.innerHTML = `<p class="dashboard-empty">${escapeHtml(message)}</p>`;
        });
        dashboardMessage(message);
      });
    }
    if (document.querySelector('#dashboard-link')) {
      document.querySelector('#dashboard-link').hidden = !session.authenticated;
      document.querySelector('#login-link').hidden = session.authenticated;
      document.querySelector('#register-link').hidden = session.authenticated;
      document.querySelector('#dashboard-link').href = session.dashboard || '/dashboard.html';
    }
  }).catch((error) => {
    if (document.body.hasAttribute('data-dashboard')) dashboardMessage(error.message);
    if (document.querySelector('[data-auth-form]')) showAuthMessage(error.message);
  });
} else if (document.body.hasAttribute('data-dashboard')) {
  dashboardMessage('Your account workspace requires the API server. The homepage sample listings work without it.');
}

document.querySelectorAll('.apply-action').forEach((button) => {
  button.addEventListener('click', () => {
    window.alert('Thank you for your interest! Job application feature will be available soon.');
  });
});

document.querySelectorAll('.toggle-password').forEach((button) => {
  button.addEventListener('click', () => {
    const input = button.parentElement.querySelector('input');
    const shouldShow = input.type === 'password';
    input.type = shouldShow ? 'text' : 'password';
    button.textContent = shouldShow ? 'Hide' : 'Show';
    button.setAttribute('aria-label', shouldShow ? 'Hide password' : 'Show password');
    button.setAttribute('aria-pressed', String(shouldShow));
  });
});

document.querySelectorAll('[data-auth-form]').forEach((form) => {
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const fields = [...form.querySelectorAll('.field')];
    let valid = true;

    fields.forEach((field) => {
      const input = field.querySelector('input, select, textarea');
      let fieldValid = input.checkValidity();
      if (input.name === 'confirmPassword') {
        fieldValid = input.value.length > 0 && input.value === form.elements.password.value;
      }
      field.classList.toggle('invalid', !fieldValid);
      field.querySelector('.form-error').classList.toggle('visible', !fieldValid);
      input.setAttribute('aria-invalid', String(!fieldValid));
      if (!fieldValid) valid = false;
    });

    if (valid) {
      if (!PORTAL_API_ENABLED) {
        showAuthMessage('Sign in and registration require the API server. You can still browse and filter sample listings.');
        return;
      }
      const submit = form.querySelector('[type="submit"]');
      const originalLabel = submit.textContent;
      const mode = form.dataset.authMode;
      submit.disabled = true;
      submit.textContent = mode === 'register' ? 'Creating account…' : 'Signing in…';
      const details = new FormData(form);
      const payload = { email: details.get('email'), password: details.get('password') };
      if (mode === 'register') payload.name = details.get('name');
      if (mode === 'register') payload.role = details.get('role');
      fetch(`/api/auth/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload)
      }).then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Sign in failed. Please try again.');
        window.location.assign(result.dashboard || '/dashboard.html');
      }).catch((error) => {
        showAuthMessage(error.message === 'Failed to fetch'
          ? 'Can’t reach the authentication server. Start it with: python server.py'
          : error.message);
      }).finally(() => {
        submit.disabled = false;
        submit.textContent = originalLabel;
      });
    } else {
      form.querySelector('[aria-invalid="true"]')?.focus();
    }
  });

  form.querySelectorAll('input, select').forEach((input) => {
    const validateField = () => {
      const field = input.closest('.field');
      if (!field.classList.contains('invalid')) return;
      let valid = input.checkValidity();
      if (input.name === 'confirmPassword') valid = input.value.length > 0 && input.value === form.elements.password.value;
      field.classList.toggle('invalid', !valid);
      field.querySelector('.form-error').classList.toggle('visible', !valid);
      input.setAttribute('aria-invalid', String(!valid));
      if (input.name === 'password' && form.elements.confirmPassword) {
        const confirmation = form.elements.confirmPassword;
        const confirmationField = confirmation.closest('.field');
        if (confirmationField.classList.contains('invalid')) {
          const confirmationValid = confirmation.value.length > 0 && confirmation.value === input.value;
          confirmationField.classList.toggle('invalid', !confirmationValid);
          confirmationField.querySelector('.form-error').classList.toggle('visible', !confirmationValid);
          confirmation.setAttribute('aria-invalid', String(!confirmationValid));
        }
      }
    };
    input.addEventListener(input.tagName === 'SELECT' ? 'change' : 'input', validateField);
  });
});

const logoutButton = document.querySelector('#logout-button');
if (logoutButton) {
  logoutButton.addEventListener('click', async () => {
    if (!PORTAL_API_ENABLED) return window.location.replace('/');
    logoutButton.disabled = true;
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      window.location.replace('/');
    } catch {
      const message = document.querySelector('#dashboard-message');
      message.textContent = 'Could not reach the server. Your sign-in may still be active.';
      message.classList.add('visible', 'error');
      logoutButton.disabled = false;
    }
  });
}

loadPublicContent();
