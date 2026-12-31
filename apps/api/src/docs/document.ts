import { ModulesContainer, Reflector } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import { BRAND } from '@luxora/shared-types';
import { z } from 'zod';
import { OptionalAuth, Permit, Public, RateLimit, StepUp } from '../common/http.js';
import { SUMMARIES } from './summaries.js';

type Operation = NonNullable<OpenAPIObject['paths'][string]['get']> & { 'x-access'?: string };

const minutes = (seconds: number) => (seconds === 60 ? 'a minute' : seconds === 3600 ? 'an hour' : `${seconds / 60} minutes`);

/** The OpenAPI document. Who may call what comes from the same metadata that the guards enforce. */
export function buildOpenApi(app: NestExpressApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle(`${BRAND.name} API`)
    .setDescription(
      'Send cookies with every request. Before a POST, PATCH, PUT or DELETE, call GET /auth/csrf and copy its token into the X-CSRF-Token header. ' +
        'Errors always look like { statusCode, code, message, fields?, requestId }. Money is a string with two decimals, in INR.',
    )
    .setVersion('1.0.0')
    .addCookieAuth('lx_at')
    .build();
  const document = SwaggerModule.createDocument(app, config, {
    standardSchemaConverter: (schema) => {
      const { $schema: _, ...json } = z.toJSONSchema(schema as z.ZodType, { io: 'input', unrepresentable: 'any', target: 'openapi-3.0' });
      return { schema: json };
    },
  });
  (document.components ??= {}).schemas = {
    ...document.components.schemas,
    ApiError: {
      type: 'object',
      required: ['statusCode', 'code', 'message', 'requestId'],
      properties: {
        statusCode: { type: 'integer' },
        code: { type: 'string', description: 'Stable name for programs, for example OUT_OF_STOCK' },
        message: { type: 'string', description: 'A sentence that can be shown to a person' },
        fields: { type: 'object', additionalProperties: { type: 'string' }, description: 'Messages by form field' },
        requestId: { type: 'string', description: 'Also in the server log' },
      },
    },
  };

  const reflector = app.get(Reflector);
  const controllers = new Map<string, { prototype: Record<string, () => unknown> }>();
  for (const module of app.get(ModulesContainer).values())
    for (const { metatype } of module.controllers.values()) if (typeof metatype === 'function') controllers.set(metatype.name, metatype);

  for (const [path, operations] of Object.entries(document.paths))
    for (const operation of Object.values(operations as Record<string, Operation>)) {
      const [controller = '', method = ''] = operation.operationId?.split('_') ?? [];
      const type = controllers.get(controller);
      const summary = SUMMARIES[operation.operationId ?? ''];
      if (!type || !summary) throw new Error(`Describe ${operation.operationId} (${path}) in docs/summaries.ts`);
      const targets = [type.prototype[method]!, type as never];
      const permissions = reflector.getAllAndOverride(Permit, targets);
      const limit = reflector.getAllAndOverride(RateLimit, targets);
      const open = reflector.getAllAndOverride(Public, targets);
      const guest = reflector.getAllAndOverride(OptionalAuth, targets);
      const access = permissions ? permissions.join(' or ') : open ? 'anyone' : guest ? 'guest or signed in' : 'signed in';
      operation.summary = summary;
      operation['x-access'] = `${access}${reflector.getAllAndOverride(StepUp, targets) ? ', confirmed' : ''}`;
      operation.description = [
        `Access: ${permissions ? `staff with ${access}` : access}.`,
        operation['x-access'].endsWith('confirmed') && 'Needs POST /auth/step-up within the last few minutes.',
        limit && `At most ${limit.limit} requests in ${minutes(limit.windowSeconds)} from one address.`,
      ].filter(Boolean).join(' ');
      operation.security = open ? [] : guest ? [{}, { cookie: [] }] : [{ cookie: [] }];
      operation.responses.default = { description: 'Something went wrong', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } } };
    }
  return document;
}
