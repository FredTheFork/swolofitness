from pathlib import Path
p = Path('contracts/openapi/swolo.v1.yaml')
s = p.read_text()
block = '''  /v1/me/blocks:
    get:
      tags: [Safety]
      operationId: listBlockedMembers
      summary: Members the viewer has blocked
      security:
        - bearer: []
      responses:
        '200':
          description: Blocked members with profile summaries
          content:
            application/json:
              schema:
                type: object
                required: [data]
                properties:
                  data:
                    type: array
                    items:
                      type: object
                      required: [profile, blocked_at]
                      properties:
                        profile: {$ref: '#/components/schemas/ProfileSummary'}
                        blocked_at: {type: string, format: date-time}
                        reason: {type: string, nullable: true}
        default:
          $ref: '#/components/responses/Problem'

'''
marker = 'components:\n'
idx = s.index(marker)
p.write_text(s[:idx] + block + s[idx:])
print('blocks path patched')
