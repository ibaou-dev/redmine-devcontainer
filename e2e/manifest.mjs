// Page inventory for the Prism theme 6.x/7.x comparison sweep.
//
// IDs are real rows from the shared dev database (the 7.x stack is a restore of
// the 6.x one), so the same manifest addresses the same content on both stacks.
//   projects: cyprus-eproc(8) city-waste(9) armenia-eproc(10)
//   issues:   357 358 359     users: admin(1) pm1(18) lead1(19)

const P = 'cyprus-eproc';

// Only plugins that actually register a settings PARTIAL get a
// /settings/plugin/<id> page; the rest legitimately 404 there. Confirmed from
// Redmine itself: Redmine::Plugin.all.map { |p| [p.id, p.settings&.[](:partial)] }.
// redmine_prism is the notable exception — it declares settings but no partial
// on purpose, exposing its UI at /settings?tab=prism_theme via a helper patch,
// so it is covered as a normal page below rather than here.
export const PLUGINS = [
  'redmine_checklist', 'redmine_cicd', 'redmine_eproc_registry',
  'redmine_git_mirror', 'redmine_oauth', 'redmine_subtask_governance',
];

export const PAGES = [
  // ── anonymous-reachable ────────────────────────────────────────────────
  { id: 'login',            path: '/login',                               auth: false },
  { id: 'register',         path: '/account/register',                    auth: false },
  { id: 'lost-password',    path: '/account/lost_password',               auth: false },
  { id: 'home',             path: '/',                                    auth: false },
  { id: 'projects',         path: '/projects',                            auth: false },
  { id: 'activity-global',  path: '/activity',                            auth: false },
  { id: 'issues-global',    path: '/issues',                              auth: false },
  { id: 'search',           path: '/search?q=test',                       auth: false },
  { id: 'news-global',      path: '/news',                                auth: false },
  { id: 'project-overview', path: `/projects/${P}`,                       auth: false },
  { id: 'project-issues',   path: `/projects/${P}/issues`,                auth: false },
  { id: 'project-activity', path: `/projects/${P}/activity`,              auth: false },
  { id: 'project-gantt',    path: `/projects/${P}/issues/gantt`,          auth: false },
  { id: 'project-calendar', path: `/projects/${P}/issues/calendar`,       auth: false },
  { id: 'project-roadmap',  path: `/projects/${P}/roadmap`,               auth: false },
  { id: 'project-wiki',     path: `/projects/${P}/wiki`,                  auth: false },
  { id: 'issue-detail',     path: '/issues/357',                          auth: false },

  // sim-eproc is the one PUBLIC project carrying issues (20), so these reach real
  // content anonymously — the private projects all redirect to /login.
  { id: 'sim-overview',     path: '/projects/sim-eproc',                  auth: false },
  { id: 'sim-issues',       path: '/projects/sim-eproc/issues',           auth: false },
  { id: 'sim-activity',     path: '/projects/sim-eproc/activity',         auth: false },
  { id: 'sim-gantt',        path: '/projects/sim-eproc/issues/gantt?months=6&zoom=3', auth: false },
  { id: 'sim-calendar',     path: '/projects/sim-eproc/issues/calendar',  auth: false },
  { id: 'sim-roadmap',      path: '/projects/sim-eproc/roadmap',          auth: false },

  // ── authenticated: personal ────────────────────────────────────────────
  { id: 'my-page',          path: '/my/page',                             auth: true },
  { id: 'my-account',       path: '/my/account',                          auth: true },

  // ── authenticated: forms (the densest styling surface) ─────────────────
  { id: 'issue-new',        path: `/projects/${P}/issues/new`,            auth: true },
  { id: 'issue-edit',       path: '/issues/357/edit',                     auth: true },
  { id: 'time-entry-new',   path: '/time_entries/new',                    auth: true },
  { id: 'project-new',      path: '/projects/new',                        auth: true },

  // ── authenticated: project settings tabs ───────────────────────────────
  { id: 'proj-set-info',    path: `/projects/${P}/settings`,              auth: true },
  { id: 'proj-set-members', path: `/projects/${P}/settings/members`,      auth: true },
  { id: 'proj-set-versions',path: `/projects/${P}/settings/versions`,     auth: true },
  { id: 'proj-set-issues',  path: `/projects/${P}/settings/issues`,       auth: true },

  // ── authenticated: administration ──────────────────────────────────────
  { id: 'admin-index',      path: '/admin',                               auth: true },
  { id: 'admin-projects',   path: '/admin/projects',                      auth: true },
  { id: 'admin-users',      path: '/users',                               auth: true },
  { id: 'admin-user-edit',  path: '/users/18/edit',                       auth: true },
  { id: 'admin-user-new',   path: '/users/new',                           auth: true },
  { id: 'admin-groups',     path: '/groups',                              auth: true },
  { id: 'admin-roles',      path: '/roles',                               auth: true },
  { id: 'admin-role-new',   path: '/roles/new',                           auth: true },
  { id: 'admin-trackers',   path: '/trackers',                            auth: true },
  { id: 'admin-statuses',   path: '/issue_statuses',                      auth: true },
  { id: 'admin-workflows',  path: '/workflows/edit',                      auth: true },
  { id: 'admin-custom-f',   path: '/custom_fields',                       auth: true },
  { id: 'admin-enums',      path: '/enumerations',                        auth: true },
  { id: 'admin-settings',   path: '/settings',                            auth: true },
  { id: 'admin-set-display',path: '/settings?tab=display',                auth: true },
  { id: 'admin-set-issues', path: '/settings?tab=issues',                 auth: true },
  { id: 'admin-plugins',    path: '/admin/plugins',                       auth: true },
  { id: 'admin-info',       path: '/admin/info',                          auth: true },
  // The theme's own configuration UI — colour pickers, feature flags. Easily the
  // densest styling surface in the whole set, and it lives on a settings tab
  // rather than at /settings/plugin/redmine_prism.
  { id: 'prism-settings',   path: '/settings?tab=prism_theme',            auth: true },

  // ── authenticated: first-party plugin surfaces ─────────────────────────
  { id: 'pl-kanban',        path: `/projects/${P}/kanban`,                auth: true },
  { id: 'pl-custom-wf',     path: '/custom_workflows',                    auth: true },
  { id: 'pl-oauth',         path: '/oauth_providers',                     auth: true },
  { id: 'pl-checklist-tpl', path: '/checklist_templates',                 auth: true },
  { id: 'pl-ext-refs',      path: '/external_ref_systems',                auth: true },

  // plugin settings forms — one per plugin, generated below
  ...PLUGINS.map(p => ({ id: `set-${p}`, path: `/settings/plugin/${p}`, auth: true })),
];
