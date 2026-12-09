/** English copy under `settings.permissions.check.*`: the "Can …?" line on Test permissions. */
export const permissionCheckEn = {
  "settings.permissions.check.can": "Can {name}",
  "settings.permissions.check.of": "of",
  "settings.permissions.check.questionMark": "?",
  "settings.permissions.check.action": "Action",
  "settings.permissions.check.object": "Object",
  "settings.permissions.check.field": "Field",
  "settings.permissions.check.subject": "Subject",
  "settings.permissions.check.anyField": "Any field",
  "settings.permissions.check.fieldNamed": "the {field}",
  "settings.permissions.check.grantParts": "{action} {object} · {scope}",
  "settings.permissions.check.loadFailed": "The check could not be answered.",
  "settings.permissions.check.themselves": "{name} (themselves)",
  "settings.permissions.check.allowedByGrant": "Yes, via {profile} · {scope}.",
  "settings.permissions.check.allowedWithNoGrant": "Yes.",
  "settings.permissions.check.request": "Yes, as a request that needs approval.",
  "settings.permissions.check.ownerDeletion": "No. Nobody can delete the owner.",
  "settings.permissions.check.actsAsSelf": "No. Nobody can act as themselves.",
  "settings.permissions.check.actsAsProfiles":
    "No. Acting as {subject} needs every profile they hold.",
  "settings.permissions.check.grantRemoved":
    'No. {profile}\'s built-in grant "{grant}" is switched off in this workspace.',
  "settings.permissions.check.grantRemovedUnnamed":
    "No. {profile}'s built-in grant is switched off in this workspace.",
  "settings.permissions.check.whatOfObject": "{action} {object}",
  "settings.permissions.check.whatOfField": "{action} {field}",
  "settings.permissions.check.outOfReach": "No. Their grants to {what} reach {scopes}; {ending}.",
  "settings.permissions.check.reportsTo": "{subject} reports to {manager}",
  "settings.permissions.check.reportsToNobody": "{subject} reports to nobody",
  "settings.permissions.check.notThemselves": "not themselves",
  "settings.permissions.check.sensitiveField":
    "No: it's sensitive, so only a grant naming it opens it.",
  "settings.permissions.check.noGrant":
    "No. No profile {person} holds lets them {action} {object}.",
  "settings.permissions.check.grant.employee.manage.all": "Manage everyone",
  "settings.permissions.check.grant.working_pattern.manage.all":
    "Manage everyone's working patterns",
  "settings.permissions.check.grant.time_off.manage.all": "Manage everyone's time off",
  "settings.permissions.check.grant.terms.manage.all": "Manage terms",
  "settings.permissions.check.grant.process_run.manage.all": "Manage everyone's process runs",
  "settings.permissions.check.grant.employee.read.all": "View everyone",
  "settings.permissions.check.grant.employee.update.self": "Edit their own details",
  "settings.permissions.check.grant.employee.update.reports": "Edit their reports' details",
  "settings.permissions.check.grant.employee.act_as.direct_reports": "Act as their direct reports",
  "settings.permissions.check.grant.working_pattern.read.self": "View their own working pattern",
  "settings.permissions.check.grant.working_pattern.read.reports":
    "View their reports' working patterns",
  "settings.permissions.check.grant.time_off.read.self": "View their own time off",
  "settings.permissions.check.grant.time_off.create.self": "Ask for their own time off",
  "settings.permissions.check.grant.time_off.delete.self": "Cancel their own time off",
  "settings.permissions.check.grant.time_off.read.reports": "View their reports' time off",
} as const;
