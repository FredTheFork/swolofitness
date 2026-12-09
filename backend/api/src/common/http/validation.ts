import type { ValidationError } from 'class-validator';
import { Errors, type FieldIssue } from '../app-error.js';

function flatten(errors: readonly ValidationError[], parent = ''): FieldIssue[] {
  const issues: FieldIssue[] = [];
  for (const error of errors) {
    const field = parent ? `${parent}.${error.property}` : error.property;
    for (const message of Object.values(error.constraints ?? {})) {
      issues.push({ field, code: 'invalid_value', message });
    }
    if (error.children && error.children.length > 0) {
      issues.push(...flatten(error.children, field));
    }
  }
  return issues;
}

/**
 * Global ValidationPipe exception factory. The contract returns 400
 * `validation_failed` with a field list, never a Nest default message array.
 */
export function validationExceptionFactory(errors: ValidationError[]) {
  return Errors.validation(flatten(errors));
}
