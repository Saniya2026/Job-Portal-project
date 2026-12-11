const escapeAdmin = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const PORTAL_API_ENABLED = window.PORTAL_CONFIG?.USE_API === true;
const adminRequest = async (url, options = {}) => {
  if (!PORTAL_API_ENABLED) throw new Error('Admin tools require the API server.');
  const response = await fetch(url, { ...options, headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}) } });
  const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Request failed.'); return data;
};
const adminError = (message) => { const node = document.querySelector('#admin-message'); node.textContent = message; node.className = 'auth-notice visible error dashboard-error'; };
const loadAdmin = async () => {
  try {
    const data = await adminRequest('/api/admin/summary');
    const activeJobs = data.jobs.filter((job) => job.active).length;
    document.querySelector('#admin-metrics').innerHTML = `<article><span>Accounts</span><strong>${data.users.length}</strong></article><article><span>Employers</span><strong>${data.employers}</strong></article><article><span>Approved openings</span><strong>${data.jobs.filter((job) => job.active && job.approval_status === 'approved').length}</strong></article><article><span>Applications</span><strong>${data.applications}</strong></article><article><span>Open reports</span><strong>${data.reports.filter((report) => report.status === 'Open').length}</strong></article>`;
    document.querySelector('#admin-users').innerHTML = data.users.map((user) => `<article class="dashboard-row"><div class="dashboard-row-copy"><strong>${escapeAdmin(user.name)}</strong><span>${escapeAdmin(user.email)}</span></div><select data-user-role="${user.id}" ${user.role === 'admin' ? 'disabled' : ''}><option value="seeker" ${user.role === 'seeker' ? 'selected' : ''}>Job seeker</option><option value="employer" ${user.role === 'employer' ? 'selected' : ''}>Employer</option><option value="admin" ${user.role === 'admin' ? 'selected' : ''}>Admin</option></select></article>`).join('') || '<p class="dashboard-empty">No accounts yet.</p>';
    document.querySelector('#admin-jobs').innerHTML = data.jobs.map((job) => `<article class="dashboard-row"><div class="dashboard-row-copy"><strong>${escapeAdmin(job.title)}</strong><span>${escapeAdmin(job.company)} · ${escapeAdmin(job.location)}${job.is_demo ? ' · Sample listing' : ''}</span></div><label class="status-control"><span class="sr-only">Listing approval status</span><select data-job-approval="${escapeAdmin(job.id)}"><option value="pending" ${job.approval_status === 'pending' ? 'selected' : ''}>Pending</option><option value="approved" ${job.approval_status === 'approved' ? 'selected' : ''}>Approved</option><option value="rejected" ${job.approval_status === 'rejected' ? 'selected' : ''}>Rejected</option></select></label><span class="job-type">${job.active ? 'OPEN' : 'CLOSED'}</span>${job.active ? `<button class="small-button danger" data-remove-job="${escapeAdmin(job.id)}" type="button">Close listing</button>` : ''}</article>`).join('') || '<p class="dashboard-empty">No job listings yet.</p>';
    document.querySelector('#admin-reports').innerHTML = data.reports.map((report) => `<article class="dashboard-row"><div class="dashboard-row-copy"><strong>${escapeAdmin(report.job_title || report.job_id)}</strong><span>${escapeAdmin(report.reporter)} · ${escapeAdmin(report.reason)}</span></div><label class="status-control"><span class="sr-only">Report status</span><select data-report-status="${report.id}">${['Open','Resolved','Dismissed'].map((status) => `<option ${status === report.status ? 'selected' : ''}>${status}</option>`).join('')}</select></label></article>`).join('') || '<p class="dashboard-empty">No job listing reports.</p>';
  } catch (error) { adminError(error.message); }
};
document.body.addEventListener('change', async (event) => {
  const select = event.target.closest('[data-user-role]'); if (!select) return;
  try { await adminRequest(`/api/admin/users/${select.dataset.userRole}`, { method: 'PUT', body: JSON.stringify({ role: select.value }) }); }
  catch (error) { adminError(error.message); }
});
document.body.addEventListener('change', async (event) => {
  const approval = event.target.closest('[data-job-approval]');
  const report = event.target.closest('[data-report-status]');
  try {
    if (approval) await adminRequest(`/api/admin/jobs/${encodeURIComponent(approval.dataset.jobApproval)}`, { method: 'PUT', body: JSON.stringify({ approvalStatus: approval.value }) });
    if (report) await adminRequest(`/api/admin/reports/${report.dataset.reportStatus}`, { method: 'PUT', body: JSON.stringify({ status: report.value }) });
    if (approval || report) await loadAdmin();
  } catch (error) { adminError(error.message); }
});
document.body.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-remove-job]'); if (!button) return;
  try { await adminRequest(`/api/admin/jobs/${encodeURIComponent(button.dataset.removeJob)}`, { method: 'DELETE' }); await loadAdmin(); }
  catch (error) { adminError(error.message); }
});
document.querySelector('#admin-logout').addEventListener('click', async () => { if (!PORTAL_API_ENABLED) return location.replace('/'); await adminRequest('/api/auth/logout', { method: 'POST' }); location.replace('/'); });
if (PORTAL_API_ENABLED) loadAdmin();
else adminError('Admin tools require the API server. The homepage is available with sample data.');
