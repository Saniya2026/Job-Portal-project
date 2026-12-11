const escapeEmployer = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const PORTAL_API_ENABLED = window.PORTAL_CONFIG?.USE_API === true;
const employerRequest = async (url, options = {}) => {
  if (!PORTAL_API_ENABLED) throw new Error('Employer tools require the API server.');
  const response = await fetch(url, { ...options, headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}) } });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed.');
  return data;
};
const employerError = (message) => {
  const element = document.querySelector('#employer-message');
  element.textContent = message;
  element.className = 'auth-notice visible error dashboard-error';
};
const loadEmployer = async () => {
  try {
    const [jobs, applications, profile] = await Promise.all([employerRequest('/api/employer/jobs'), employerRequest('/api/employer/applications'), employerRequest('/api/employer/profile')]);
    const companyForm = document.querySelector('#company-profile-form');
    companyForm.elements.companyName.value = profile.companyName || '';
    companyForm.elements.companyWebsite.value = profile.companyWebsite || '';
    companyForm.elements.companyDescription.value = profile.companyDescription || '';
    document.querySelector('#employer-job-list').innerHTML = jobs.jobs.map((job) => `<article class="dashboard-row employer-listing"><div class="dashboard-row-copy"><strong>${escapeEmployer(job.title)}</strong><span>${escapeEmployer(job.company)} · ${escapeEmployer(job.location)} · ${escapeEmployer(job.employment_type)}</span></div><span class="job-type">${job.active ? 'OPEN' : 'CLOSED'}</span><details class="edit-listing"><summary>Edit</summary><form data-edit-job="${escapeEmployer(job.id)}" class="inline-edit"><label>Title<input name="title" required value="${escapeEmployer(job.title)}"></label><label>Company<input name="company" required value="${escapeEmployer(job.company)}"></label><label>Location<input name="location" required value="${escapeEmployer(job.location)}"></label><label>Category<input name="category" required value="${escapeEmployer(job.category)}"></label><label>Employment type<select name="employmentType">${['Full-time','Part-time','Contract','Internship','Remote'].map((type) => `<option ${type === job.employment_type ? 'selected' : ''}>${type}</option>`).join('')}</select></label><label>Experience<select name="experienceLevel">${['Fresher','Internship','1-3 years','3-5 years'].map((level) => `<option ${level === job.experience_level ? 'selected' : ''}>${level}</option>`).join('')}</select></label><label>Minimum salary (LPA)<input name="salaryMin" type="number" min="0" value="${job.salary_min ? Math.round(job.salary_min / 100000) : ''}"></label><label>Maximum salary (LPA)<input name="salaryMax" type="number" min="0" value="${job.salary_max ? Math.round(job.salary_max / 100000) : ''}"></label><label>Salary display<input name="salary" value="${escapeEmployer(job.salary)}"></label><label class="wide-field">Skills<input name="skills" value="${escapeEmployer(job.skills)}"></label><label class="wide-field">Description<textarea name="description" required rows="3">${escapeEmployer(job.description)}</textarea></label><label class="wide-field">Responsibilities<textarea name="responsibilities" rows="3">${escapeEmployer(job.responsibilities)}</textarea></label><label class="wide-field">Qualifications<textarea name="qualifications" rows="3">${escapeEmployer(job.qualifications)}</textarea></label><button class="small-button" type="submit">Save changes</button></form></details>${job.active ? `<button class="small-button danger" data-close-job="${escapeEmployer(job.id)}" type="button">Close listing</button>` : ''}</article>`).join('') || '<p class="dashboard-empty">You have not posted any openings yet.</p>';
    document.querySelector('#employer-applications').innerHTML = applications.applications.map((application) => `<article class="dashboard-row"><div class="dashboard-row-copy"><strong>${escapeEmployer(application.applicant_name)} · ${escapeEmployer(application.job_title)}</strong><span>${escapeEmployer(application.applicant_email)} · Applied ${new Date(application.created_at * 1000).toLocaleDateString()}</span></div>${application.resume_path ? `<a class="small-button" href="/api/employer/applications/${application.id}/resume">Download resume</a>` : '<span class="section-caption">No resume</span>'}<label class="status-control"><span class="sr-only">Application status</span><select data-application-status="${application.id}">${['Submitted','Reviewing','Shortlisted','Interview','Rejected','Hired'].map((status) => `<option ${status === application.status ? 'selected' : ''}>${status}</option>`).join('')}</select></label></article>`).join('') || '<p class="dashboard-empty">New applications will appear here.</p>';
  } catch (error) { employerError(error.message); }
};
document.querySelector('#company-profile-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget; const button = form.querySelector('[type="submit"]'); const status = document.querySelector('#company-profile-status');
  button.disabled = true; status.textContent = 'Saving…';
  try { await employerRequest('/api/employer/profile', { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(form))) }); status.textContent = 'Company profile saved.'; }
  catch (error) { status.textContent = error.message; }
  finally { button.disabled = false; }
});
document.querySelector('#post-job-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('[type="submit"]');
  const status = document.querySelector('#post-job-status');
  button.disabled = true; status.textContent = 'Publishing…';
  try {
    await employerRequest('/api/employer/jobs', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
    form.reset(); status.textContent = 'Job published.'; await loadEmployer();
  } catch (error) { status.textContent = error.message; }
  finally { button.disabled = false; }
});
document.body.addEventListener('submit', async (event) => {
  const form = event.target.closest('[data-edit-job]');
  if (!form) return;
  event.preventDefault();
  try {
    const result = await employerRequest(`/api/employer/jobs/${encodeURIComponent(form.dataset.editJob)}`, { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
    if (result.ok) await loadEmployer();
  } catch (error) { employerError(error.message); }
});
document.body.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-close-job]'); if (!button) return;
  if (!window.confirm('Close this job listing? It will no longer appear in search.')) return;
  try { await employerRequest(`/api/employer/jobs/${encodeURIComponent(button.dataset.closeJob)}`, { method: 'DELETE' }); await loadEmployer(); }
  catch (error) { employerError(error.message); }
});
document.body.addEventListener('change', async (event) => {
  const select = event.target.closest('[data-application-status]'); if (!select) return;
  try { await employerRequest(`/api/employer/applications/${select.dataset.applicationStatus}`, { method: 'PUT', body: JSON.stringify({ status: select.value }) }); }
  catch (error) { employerError(error.message); }
});
document.querySelector('#employer-logout').addEventListener('click', async () => { if (!PORTAL_API_ENABLED) return location.replace('/'); await employerRequest('/api/auth/logout', { method: 'POST' }); location.replace('/'); });
if (PORTAL_API_ENABLED) loadEmployer();
else employerError('Employer tools require the API server. The homepage is available with sample data.');
