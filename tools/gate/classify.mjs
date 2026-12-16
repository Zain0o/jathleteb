// Shared pure gate classification (lead-kit #110): path globs -> PR types and required checks.
// No network, filesystem or clock access.
export function globToRegExp(glob) {
  let src = "";
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i];
    if (ch === "*") {
      if (glob[i + 1] === "*") {
        i++;
        if (glob[i + 1] === "/") {
          i++;
          src += "(?:.*/)?";
        } else {
          src += ".*";
        }
      } else {
        src += "[^/]*";
      }
    } else if (ch === "?") {
      src += "[^/]";
    } else {
      src += ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
  }
  return new RegExp("^" + src + "$");
}

export function normalizePath(file) {
  return String(file).replace(/\\/g, "/").replace(/^\.\//, "").trim();
}

function matchesAny(file, patterns, cache) {
  return (patterns || []).some((glob) => {
    let re = cache.get(glob);
    if (!re) {
      re = globToRegExp(glob);
      cache.set(glob, re);
    }
    return re.test(file);
  });
}

export function normalizeGateConfig(raw) {
  const gate = raw && typeof raw === "object" ? raw : {};
  return {
    contexts: Array.isArray(gate.contexts) ? gate.contexts : [],
    guards: Array.isArray(gate.guards) ? gate.guards : [],
    bannedWords: Array.isArray(gate.bannedWords) ? gate.bannedWords : [],
    precedence: Array.isArray(gate.precedence) ? gate.precedence : [],
    defaultType: typeof gate.defaultType === "string" ? gate.defaultType : null,
    checkAliases:
      gate.checkAliases && typeof gate.checkAliases === "object"
        ? gate.checkAliases
        : {},
    nonRequired: Array.isArray(gate.nonRequired) ? gate.nonRequired : [],
    speedThresholds:
      gate.speedThresholds && typeof gate.speedThresholds === "object"
        ? gate.speedThresholds
        : {},
    types: gate.types && typeof gate.types === "object" ? gate.types : {},
    workflowDoc:
      gate.workflowDoc && typeof gate.workflowDoc === "object"
        ? gate.workflowDoc
        : null,
  };
}

export function expandChecks(checks, gate) {
  const out = [];
  const add = (check) => {
    if (
      check === "guards" &&
      Array.isArray(gate.guards) &&
      gate.guards.length
    ) {
      gate.guards.forEach(add);
    } else if (typeof check === "string" && check && !out.includes(check)) {
      out.push(check);
    }
  };
  for (const check of checks || []) add(check);
  return out;
}

export function classify(files, gateConfig) {
  const gate = normalizeGateConfig(gateConfig);
  const changed = [
    ...new Set((files || []).map(normalizePath).filter(Boolean)),
  ];
  const cache = new Map();
  const typeNames = Object.keys(gate.types);
  const order = [
    ...gate.precedence.filter((type) => typeNames.includes(type)),
    ...typeNames.filter((type) => !gate.precedence.includes(type)).sort(),
  ];
  let types = [];
  const requiredChecks = [];
  const add = (check) => {
    for (const name of expandChecks([check], gate)) {
      if (!requiredChecks.includes(name)) requiredChecks.push(name);
    }
  };
  for (const type of order) {
    const rule = gate.types[type];
    if (!rule || !changed.some((file) => matchesAny(file, rule.paths, cache)))
      continue;
    types.push(type);
    for (const check of rule.required || []) add(check);
    for (const [check, cond] of Object.entries(rule.whenChanged || {})) {
      if (changed.some((file) => matchesAny(file, cond.paths, cache)))
        add(check);
    }
  }
  if (!types.length && gate.defaultType && gate.types[gate.defaultType]) {
    types = [gate.defaultType];
    for (const check of gate.types[gate.defaultType].required || []) add(check);
    for (const [check, cond] of Object.entries(
      gate.types[gate.defaultType].whenChanged || {},
    )) {
      if (changed.some((file) => matchesAny(file, cond.paths, cache)))
        add(check);
    }
  }
  return { types, requiredChecks };
}

export function checkCandidates(check, gateConfig) {
  const gate = normalizeGateConfig(gateConfig);
  const alias = gate.checkAliases[check];
  const extra = Array.isArray(alias)
    ? alias
    : typeof alias === "string"
      ? [alias]
      : [];
  return [check, ...extra.filter((name) => name !== check)];
}
