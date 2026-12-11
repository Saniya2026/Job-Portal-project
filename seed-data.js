// Static sample listings for deployments that do not have the API server.
(() => {
  const categoryDetails = {
    Technology: 'Build, test, and maintain reliable software and data products. Work with teammates to review changes, solve technical problems, and document delivery.',
    Engineering: 'Support the design, analysis, and safe delivery of engineering work. Coordinate with project teams, document decisions, and follow quality practices.',
    Design: 'Turn product and brand needs into clear, accessible experiences. Share work early, incorporate research and feedback, and maintain consistent design systems.',
    Business: 'Help teams plan and deliver measurable business outcomes. Coordinate with partners, maintain clear records, and communicate progress and risks.',
    Other: 'Provide dependable support for customers and internal teams. Prioritize clear communication, accurate documentation, and thoughtful follow-through.'
  };

  const rows = [
    ['python-developer','Python Developer','XYZ Solutions','Pune','Technology','Python, Django, SQL',600000,1200000,'Full-time','Fresher'],
    ['java-developer','Java Developer','Infosys','Bengaluru','Technology','Java, Spring Boot, REST APIs',700000,1400000,'Full-time','1-3 years'],
    ['full-stack-developer','Full Stack Developer','Nexa Labs','Hyderabad','Technology','React, Node.js, PostgreSQL',900000,1800000,'Full-time','1-3 years'],
    ['frontend-developer','Frontend Developer','PixelCraft','Mumbai','Technology','HTML, CSS, JavaScript, accessibility',600000,1300000,'Full-time','Fresher'],
    ['backend-developer','Backend Developer','CloudHarbor','Pune','Technology','Python, APIs, PostgreSQL',800000,1600000,'Full-time','1-3 years'],
    ['react-developer','React Developer','BrightByte','Remote','Technology','React, TypeScript, CSS',800000,1700000,'Remote','1-3 years'],
    ['web-developer','Web Developer','ABC Technologies','Mumbai','Technology','HTML, CSS, JavaScript',500000,1000000,'Full-time','Fresher'],
    ['software-engineer','Software Engineer','Tech Solutions','Navi Mumbai','Technology','Data structures, testing, Git',800000,1600000,'Full-time','1-3 years'],
    ['data-analyst','Data Analyst','Northstar Analytics','Chennai','Technology','SQL, Excel, Power BI',550000,1100000,'Full-time','Fresher'],
    ['data-scientist','Data Scientist','QuantaWorks','Bengaluru','Technology','Python, statistics, machine learning',1200000,2400000,'Full-time','3-5 years'],
    ['ai-ml-engineer','AI/ML Engineer','Aster AI','Hyderabad','Technology','Python, PyTorch, model evaluation',1400000,2800000,'Full-time','1-3 years'],
    ['cybersecurity-analyst','Cybersecurity Analyst','SecureGrid','Delhi','Technology','Security monitoring, SIEM, networking',800000,1600000,'Full-time','1-3 years'],
    ['cloud-engineer','Cloud Engineer','Nimbus Systems','Remote','Technology','AWS, Docker, CI/CD',1100000,2200000,'Remote','3-5 years'],
    ['computer-engineer','Computer Engineer','Vertex Devices','Noida','Engineering','Computer hardware, Linux, troubleshooting',500000,1000000,'Full-time','Fresher'],
    ['mechanical-engineer','Mechanical Engineer','ForgeWorks','Pune','Engineering','CAD, manufacturing, quality',500000,950000,'Full-time','1-3 years'],
    ['civil-engineer','Civil Engineer','UrbanSpan Infra','Ahmedabad','Engineering','AutoCAD, site planning, estimation',450000,900000,'Full-time','Fresher'],
    ['electrical-engineer','Electrical Engineer','VoltEdge Energy','Chennai','Engineering','Power systems, circuit design, safety',550000,1100000,'Full-time','1-3 years'],
    ['ui-ux-designer','UI/UX Designer','Mosaic Product Studio','Mumbai','Design','Figma, prototyping, user research',700000,1400000,'Full-time','Fresher'],
    ['graphic-designer','Graphic Designer','Paperplane Creative','Jaipur','Design','Illustrator, Photoshop, branding',400000,800000,'Full-time','Fresher'],
    ['web-designer','Web Designer','Studio Loom','Remote','Design','Figma, responsive design, CSS',500000,1000000,'Remote','1-3 years'],
    ['digital-marketing-executive','Digital Marketing Executive','MarketSpring','Mumbai','Business','SEO, analytics, campaign planning',450000,900000,'Full-time','Fresher'],
    ['hr-executive','HR Executive','PeopleFirst Services','Gurugram','Business','Recruitment, HR operations, communication',400000,800000,'Full-time','Fresher'],
    ['business-analyst','Business Analyst','Cedar Consulting','Bengaluru','Business','Requirements, SQL, process mapping',800000,1500000,'Full-time','1-3 years'],
    ['sales-executive','Sales Executive','Pioneer Commerce','Kolkata','Business','Client relationships, negotiation, CRM',350000,750000,'Full-time','Fresher'],
    ['project-manager','Project Manager','BluePeak Digital','Hyderabad','Business','Agile, planning, stakeholder management',1200000,2200000,'Full-time','3-5 years'],
    ['content-writer','Content Writer','Wordsmith Media','Remote','Other','Research, editing, SEO writing',350000,700000,'Remote','Fresher'],
    ['customer-support-executive','Customer Support Executive','CareLoop','Pune','Other','Customer service, written communication',300000,550000,'Full-time','Fresher'],
    ['accountant','Accountant','Ledger & Co.','Delhi','Other','Accounting, GST, Excel',450000,850000,'Full-time','1-3 years'],
    ['product-design-intern','Product Design Intern','Mosaic Product Studio','Mumbai','Design','Figma, visual design, curiosity',180000,300000,'Internship','Internship'],
    ['remote-customer-success','Remote Customer Success Associate','BrightByte','Remote','Other','Customer success, onboarding, communication',500000,900000,'Remote','Fresher']
  ];

  const jobs = rows.map(([id, title, company, location, category, skills, salary_min, salary_max, employment_type, experience_level]) => {
    const responsibilities = categoryDetails[category];
    return {
      id, title, company, company_logo: company.slice(0, 1).toUpperCase(), location, category, skills,
      description: `Sample listing: ${company} is seeking a ${title} to join its ${category.toLowerCase()} team. ${responsibilities}`,
      responsibilities,
      qualifications: `Relevant experience or training in ${category.toLowerCase()}; familiarity with ${skills}; clear communication and collaborative work habits.`,
      salary_min, salary_max,
      salary: `₹${Math.floor(salary_min / 100000)}–${Math.floor(salary_max / 100000)} LPA`,
      employment_type, experience_level,
      experience_years: experience_level === 'Fresher' || experience_level === 'Internship' ? 0 : experience_level === '1-3 years' ? 1 : 3,
      remote: location === 'Remote' || employment_type === 'Remote',
      is_demo: 1, approval_status: 'approved', active: 1
    };
  });

  const countBy = (field) => {
    const counts = new Map();
    jobs.forEach((job) => counts.set(job[field], (counts.get(job[field]) || 0) + 1));
    return [...counts].map(([value, openings]) => ({ value, openings }))
      .sort((a, b) => b.openings - a.openings || a.value.localeCompare(b.value));
  };

  const companies = countBy('company').map(({ value: company, openings }) => ({ company, openings }));
  const categories = countBy('category').map(({ value: category, openings }) => ({ category, openings }));
  window.PORTAL_SEED_DATA = Object.freeze({
    jobs: Object.freeze(jobs),
    companies: Object.freeze(companies),
    categories: Object.freeze(categories),
    stats: Object.freeze({ jobs: jobs.length, companies: companies.length, applications: 0 })
  });
})();
