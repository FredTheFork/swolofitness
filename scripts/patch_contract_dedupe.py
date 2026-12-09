from pathlib import Path

p = Path('contracts/openapi/swolo.v1.yaml')
s = p.read_text()

def remove_block(text: str, start_marker: str, end_marker: str) -> str:
    start = text.index(start_marker)
    end = text.index(end_marker, start + len(start_marker))
    return text[:start] + text[end:]

s = remove_block(s, '  /v1/admin/reports:\n', '  /v1/admin/reports/{reportId}/triage:\n')
s = remove_block(s, '  /v1/admin/cases/{caseId}:\n', '  /v1/admin/cases/{caseId}/assign:\n')
s = remove_block(
    s,
    '  /v1/admin/enforcements/{enforcementId}/revoke:\n',
    '  /v1/admin/appeals:\n',
)

# Existing report queue uses `state`; implementation and docs use `status`.
s = s.replace("""        - name: state
          in: query
          schema:
            type: string
            enum: [open, triaged, closed]""", """        - name: status
          in: query
          schema:
            type: string
            enum: [open, triaged, resolved, dismissed]
        - name: target_type
          in: query
          schema:
            type: string""", 1)

# Existing revocation response returns the revoked record.
s = s.replace("""        '204':
          description: Revoked
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/audit:""", """        '200':
          description: Enforcement revoked
          content:
            application/json:
              schema:
                type: object
                additionalProperties: true
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/audit:""")

p.write_text(s)
print('deduplicated')
