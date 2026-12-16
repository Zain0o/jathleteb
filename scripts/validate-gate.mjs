#!/usr/bin/env node
// Minimal JSON Schema checker for .agents/gate.json (the subset gate.schema.json uses). Node built-ins only.
// Usage: node scripts/validate-gate.mjs [gate.json] [gate.schema.json]
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const typeOf = (v) =>
  v === null ? "null" : Array.isArray(v) ? "array" : typeof v;

function resolveRef(root, ref) {
  if (!ref.startsWith("#/")) throw new Error("unsupported $ref: " + ref);
  return ref
    .slice(2)
    .split("/")
    .reduce((node, key) => node[key], root);
}

function check(root, schema, value, at, problems) {
  if (schema.$ref)
    return check(root, resolveRef(root, schema.$ref), value, at, problems);
  if (schema.oneOf) {
    const matches = schema.oneOf.filter((sub) => {
      const local = [];
      check(root, sub, value, at, local);
      return local.length === 0;
    });
    if (matches.length !== 1)
      problems.push(`${at}: must match exactly one oneOf schema`);
    return;
  }
  if (schema.const !== undefined && value !== schema.const)
    problems.push(`${at}: must equal ${schema.const}`);
  if (schema.enum && !schema.enum.includes(value))
    problems.push(`${at}: must be one of ${schema.enum.join(", ")}`);
  if (schema.type) {
    const actual = typeOf(value);
    if (actual !== schema.type) {
      problems.push(`${at}: expected ${schema.type}, got ${actual}`);
      return;
    }
  }
  if (schema.type === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength)
      problems.push(`${at}: shorter than ${schema.minLength}`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value))
      problems.push(`${at}: does not match ${schema.pattern}`);
    return;
  }
  if (schema.type === "number") {
    if (schema.minimum !== undefined && value < schema.minimum)
      problems.push(`${at}: below minimum ${schema.minimum}`);
    return;
  }
  if (schema.type === "array") {
    if (schema.minItems !== undefined && value.length < schema.minItems)
      problems.push(`${at}: fewer than ${schema.minItems} items`);
    if (schema.items)
      value.forEach((item, i) =>
        check(root, schema.items, item, `${at}[${i}]`, problems),
      );
    return;
  }
  if (schema.type === "object") {
    for (const key of schema.required || [])
      if (!(key in value))
        problems.push(`${at}: missing required property ${key}`);
    if (
      schema.minProperties !== undefined &&
      Object.keys(value).length < schema.minProperties
    )
      problems.push(`${at}: fewer than ${schema.minProperties} properties`);
    for (const [key, child] of Object.entries(value)) {
      const prop = schema.properties && schema.properties[key];
      if (prop) check(root, prop, child, `${at}.${key}`, problems);
      else if (schema.additionalProperties === false)
        problems.push(`${at}: unknown property ${key}`);
      else if (
        schema.additionalProperties &&
        typeof schema.additionalProperties === "object"
      )
        check(
          root,
          schema.additionalProperties,
          child,
          `${at}.${key}`,
          problems,
        );
    }
  }
}

export function validate(schema, data) {
  const problems = [];
  check(schema, schema, data, "$", problems);
  return problems;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const dataFile =
    process.argv[2] || path.join(dir, "..", ".agents", "gate.json");
  const schemaFile =
    process.argv[3] || path.join(dir, "..", ".agents", "gate.schema.json");
  const problems = validate(
    JSON.parse(readFileSync(schemaFile, "utf8")),
    JSON.parse(readFileSync(dataFile, "utf8")),
  );
  if (problems.length) {
    console.error("validate-gate: FAILED\n  - " + problems.join("\n  - "));
    process.exit(1);
  }
  console.log("validate-gate: ok (" + dataFile + ")");
}
