from pathlib import Path

p = Path('contracts/openapi/swolo.v1.yaml')
s = p.read_text()

paths = r'''  /v1/admin/auth/login:
    post:
      tags: [Administration]
      operationId: staffLogin
      summary: Staff realm login (separate audience and signing key)
      security: []
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [email, password]
              properties:
                email: {type: string, format: email}
                password: {type: string, minLength: 12, maxLength: 200}
      responses:
        '200':
          description: Staff session
          content:
            application/json:
              schema: {type: object, additionalProperties: true}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/auth/logout:
    post:
      tags: [Administration]
      operationId: staffLogout
      summary: End the current staff session
      security:
        - staffBearer: []
      responses:
        '204': {description: Signed out}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/auth/me:
    get:
      tags: [Administration]
      operationId: staffMe
      summary: Current staff identity and role
      security:
        - staffBearer: []
      responses:
        '200':
          description: Staff principal
          content:
            application/json:
              schema: {type: object, additionalProperties: true}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/venue-claims:
    get:
      tags: [Administration]
      operationId: adminVenueClaims
      summary: Venue claim review queue
      security:
        - staffBearer: []
      parameters:
        - $ref: '#/components/parameters/Cursor'
        - $ref: '#/components/parameters/Limit'
      responses:
        '200':
          description: Claims
          content:
            application/json:
              schema: {type: object, additionalProperties: true}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/venue-claims/{claimId}/decision:
    post:
      tags: [Administration]
      operationId: adminVenueClaimDecision
      summary: Approve or reject a venue claim (audited)
      security:
        - staffBearer: []
      parameters:
        - name: claimId
          in: path
          required: true
          schema: {type: string, format: uuid}
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [decision]
              properties:
                decision: {type: string, enum: [approve, reject]}
                note: {type: string, maxLength: 1000}
      responses:
        '200':
          description: Claim decided
          content:
            application/json:
              schema: {type: object, additionalProperties: true}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/venues/duplicates:
    get:
      tags: [Administration]
      operationId: adminVenueDuplicates
      summary: Duplicate venue candidates
      security:
        - staffBearer: []
      responses:
        '200':
          description: Candidates
          content:
            application/json:
              schema: {type: object, additionalProperties: true}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/venues/{venueId}/verification:
    post:
      tags: [Administration]
      operationId: adminVenueVerification
      summary: Set venue verification status (audited)
      security:
        - staffBearer: []
      parameters:
        - name: venueId
          in: path
          required: true
          schema: {type: string, format: uuid}
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [status]
              properties:
                status: {type: string, enum: [unverified, pending, verified, rejected]}
                note: {type: string, maxLength: 1000}
      responses:
        '200':
          description: Venue updated
          content:
            application/json:
              schema: {type: object, additionalProperties: true}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/venues/merge:
    post:
      tags: [Administration]
      operationId: adminVenueMerge
      summary: Merge duplicate venues (audited)
      security:
        - staffBearer: []
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [source_venue_id, target_venue_id, reason]
              properties:
                source_venue_id: {type: string, format: uuid}
                target_venue_id: {type: string, format: uuid}
                reason: {type: string, minLength: 3, maxLength: 1000}
      responses:
        '200':
          description: Venues merged
          content:
            application/json:
              schema: {type: object, additionalProperties: true}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/professional-applications:
    get:
      tags: [Administration]
      operationId: adminProfessionalApplications
      summary: Trainer verification queue
      security:
        - staffBearer: []
      parameters:
        - $ref: '#/components/parameters/Cursor'
        - $ref: '#/components/parameters/Limit'
      responses:
        '200':
          description: Applications
          content:
            application/json:
              schema: {type: object, additionalProperties: true}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/professional-applications/{userId}/decision:
    post:
      tags: [Administration]
      operationId: adminProfessionalDecision
      summary: Verify or reject a trainer application (audited)
      security:
        - staffBearer: []
      parameters:
        - name: userId
          in: path
          required: true
          schema: {type: string, format: uuid}
      requestBody:
        required: true
        content:
          application/json:
            schema: {type: object, additionalProperties: true}
      responses:
        '200':
          description: Decision recorded
          content:
            application/json:
              schema: {type: object, additionalProperties: true}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/professional-qualifications/{qualificationId}/decision:
    post:
      tags: [Administration]
      operationId: adminQualificationDecision
      summary: Verify or reject a qualification (audited)
      security:
        - staffBearer: []
      parameters:
        - name: qualificationId
          in: path
          required: true
          schema: {type: string, format: uuid}
      requestBody:
        required: true
        content:
          application/json:
            schema: {type: object, additionalProperties: true}
      responses:
        '200':
          description: Decision recorded
          content:
            application/json:
              schema: {type: object, additionalProperties: true}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/payouts/run:
    post:
      tags: [Administration]
      operationId: adminRunPayouts
      summary: Run a payout period (admin only)
      security:
        - staffBearer: []
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [period_start, period_end]
              properties:
                period_start: {type: string, format: date}
                period_end: {type: string, format: date}
      responses:
        '202':
          description: Payout run accepted
          content:
            application/json:
              schema: {type: object, additionalProperties: true}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/finance/summary:
    get:
      tags: [Administration]
      operationId: adminFinanceSummary
      summary: Financial summary
      security:
        - staffBearer: []
      responses:
        '200':
          description: Summary
          content:
            application/json:
              schema: {type: object, additionalProperties: true}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/products:
    post:
      tags: [Administration]
      operationId: adminCreateProduct
      summary: Create a sellable product (audited)
      security:
        - staffBearer: []
      requestBody:
        required: true
        content:
          application/json:
            schema: {type: object, additionalProperties: true}
      responses:
        '201':
          description: Product
          content:
            application/json:
              schema: {type: object, additionalProperties: true}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/products/{productId}:
    patch:
      tags: [Administration]
      operationId: adminUpdateProduct
      summary: Update a product (audited)
      security:
        - staffBearer: []
      parameters:
        - name: productId
          in: path
          required: true
          schema: {type: string, format: uuid}
      requestBody:
        required: true
        content:
          application/json:
            schema: {type: object, additionalProperties: true}
      responses:
        '200':
          description: Product
          content:
            application/json:
              schema: {type: object, additionalProperties: true}
        default:
          $ref: '#/components/responses/Problem'

'''
marker = 'components:\n'
idx = s.index(marker)
s = s[:idx] + paths + s[idx:]
p.write_text(s)
print('staff paths patched')
