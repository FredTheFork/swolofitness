import { Injectable, type PipeTransform } from '@nestjs/common';
import { Errors } from '../app-error.js';

const UUID_V7 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * UUIDv7 is the application identifier. Nest's ParseUUIDPipe follows
 * class-validator's version defaults, which are easy to get wrong, so path
 * identifiers are validated explicitly and never reach SQL as arbitrary text.
 */
@Injectable()
export class UuidV7Pipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!UUID_V7.test(value)) {
      throw Errors.validation([
        { field: 'id', code: 'invalid_value', message: 'must be a UUID identifier' },
      ]);
    }
    return value;
  }
}
