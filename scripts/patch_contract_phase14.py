from pathlib import Path

p = Path('contracts/openapi/swolo.v1.yaml')
s = p.read_text()

start = s.index('  /v1/search:\n')
end = s.index('  # ---------------------------------------------------------------- Safety', start)
new_search = r'''  /v1/search:
    get:
      tags: [Search]
      operationId: search
      summary: Federated search across people, communities, events, venues, trainers and content
      parameters:
        - name: q
          in: query
          required: false
          schema:
            type: string
            maxLength: 120
        - name: types
          in: query
          description: Comma-separated result types; omitted means every type
          schema:
            type: string
            example: people,clubs,events
        - name: activity_node_id
          in: query
          schema:
            type: string
            format: uuid
        - name: city
          in: query
          schema:
            type: string
            maxLength: 120
        - name: country_code
          in: query
          schema:
            type: string
            pattern: '^[A-Za-z]{2}$'
        - name: latitude
          in: query
          schema:
            type: number
            format: double
            minimum: -90
            maximum: 90
        - name: longitude
          in: query
          schema:
            type: number
            format: double
            minimum: -180
            maximum: 180
        - name: radius_km
          in: query
          schema:
            type: number
            minimum: 1
            maximum: 500
        - name: availability
          in: query
          schema:
            type: string
            enum: [weekday_morning, weekday_afternoon, weekday_evening, weekend_morning, weekend_afternoon, weekend_evening, weekend]
        - name: sort
          in: query
          schema:
            type: string
            enum: [relevance, distance, newest, popular]
        - name: offset
          in: query
          schema:
            type: integer
            minimum: 0
            maximum: 200
        - $ref: '#/components/parameters/Limit'
      responses:
        '200':
          description: Results, already visibility- and block-filtered
          content:
            application/json:
              schema:
                type: object
                required: [data, page, applied]
                properties:
                  data:
                    type: array
                    items:
                      $ref: '#/components/schemas/SearchResult'
                  page:
                    $ref: '#/components/schemas/Page'
                  applied:
                    type: object
                    additionalProperties: true
        default:
          $ref: '#/components/responses/Problem'

  /v1/search/activities:
    get:
      tags: [Search]
      operationId: searchActivities
      summary: Localised activity taxonomy suggestions
      parameters:
        - name: q
          in: query
          schema:
            type: string
            maxLength: 120
        - name: locale
          in: query
          schema:
            type: string
            maxLength: 16
        - $ref: '#/components/parameters/Limit'
      responses:
        '200':
          description: Activity nodes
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
                      required: [id, slug, path, name, node_type, deep_link]
                      properties:
                        id: {type: string, format: uuid}
                        slug: {type: string}
                        path: {type: string}
                        name: {type: string}
                        node_type: {type: string}
                        deep_link: {type: string}
        default:
          $ref: '#/components/responses/Problem'

  /v1/discover:
    get:
      tags: [Search]
      operationId: discover
      summary: Personalised discovery from real preferences, social context and privacy settings
      parameters:
        - name: city
          in: query
          schema: {type: string, maxLength: 120}
        - name: country_code
          in: query
          schema: {type: string, pattern: '^[A-Za-z]{2}$'}
        - name: latitude
          in: query
          schema: {type: number, format: double}
        - name: longitude
          in: query
          schema: {type: number, format: double}
        - name: radius_km
          in: query
          schema: {type: number, minimum: 1, maximum: 500}
      responses:
        '200':
          description: Personalised discovery sections
          content:
            application/json:
              schema:
                type: object
                required: [generated_at, context, people, clubs, crews, events, venues, trainers, activities]
                properties:
                  generated_at: {type: string, format: date-time}
                  context: {type: object, additionalProperties: true}
                  people: {type: array, items: {$ref: '#/components/schemas/Recommendation'}}
                  clubs: {type: array, items: {$ref: '#/components/schemas/DiscoveryItem'}}
                  crews: {type: array, items: {$ref: '#/components/schemas/DiscoveryItem'}}
                  events: {type: array, items: {$ref: '#/components/schemas/DiscoveryItem'}}
                  venues: {type: array, items: {$ref: '#/components/schemas/DiscoveryItem'}}
                  trainers: {type: array, items: {$ref: '#/components/schemas/DiscoveryItem'}}
                  activities: {type: array, items: {$ref: '#/components/schemas/DiscoveryItem'}}
        default:
          $ref: '#/components/responses/Problem'

'''
s = s[:start] + new_search + s[end:]

s = s.replace("""                decision:
                  type: string
                  enum: [no_action, remove_content, restrict, suspend, ban]
                reason:
                  type: string
                  maxLength: 2000
                ends_at:
                  type: [string, 'null']
                  format: date-time""", """                decision:
                  type: string
                  enum: [no_action, remove_content, warn, restrict, suspend, ban, reinstate]
                reason:
                  type: string
                  maxLength: 2000
                target_user_id:
                  type: string
                  format: uuid
                content_target_type:
                  type: string
                content_target_id:
                  type: string
                  format: uuid
                scope:
                  type: string
                  enum: [account, messaging, content, events, professional]
                ends_at:
                  type: [string, 'null']
                  format: date-time""")

s = s.replace("""              required: [outcome, reason]
              properties:
                outcome:
                  type: string
                  enum: [upheld, overturned, partially_overturned]
                reason:
                  type: string
                  maxLength: 2000""", """              required: [state, note]
              properties:
                state:
                  type: string
                  enum: [granted, denied]
                note:
                  type: string
                  maxLength: 2000""")

s = s.replace("""              category:
                type: string
                enum: [social, communities, events, messages, trainers, marketing, safety]
              push:
                type: boolean
              email:
                type: boolean
              in_app:
                type: boolean""", """              category:
                type: string
                enum: [social, communities, events, messages, trainers, marketing, safety, matching]
              push:
                type: boolean
              email:
                type: boolean
              in_app:
                type: boolean
              frequency:
                type: string
                enum: [instant, daily, weekly]""")

s = s.replace("""    Notification:
      type: object
      required: [id, type, created_at, read]""", """    Notification:
      type: object
      required: [id, type, created_at]""")
s = s.replace("""        type:
          type: string
        subject_type:
          type: [string, 'null']
        subject_id:
          type: [string, 'null']
          format: uuid""", """        type:
          type: string
        category:
          type: string
        deep_link:
          type: string
        subject_type:
          type: [string, 'null']
        subject_id:
          type: [string, 'null']
          format: uuid""")
s = s.replace("""        type:
          type: string
          enum: [person, club, crew, event, venue, trainer, post, hashtag, activity]
        id:
          type: string
        title:
          type: string
        subtitle:
          type: [string, 'null']
        score:
          type: number""", """        type:
          type: string
          enum: [people, clubs, crews, events, activities, venues, trainers, posts, hashtags]
        id:
          type: string
        title:
          type: string
        subtitle:
          type: [string, 'null']
        deep_link:
          type: string
        city:
          type: [string, 'null']
        country_code:
          type: [string, 'null']
        distance_km:
          type: [number, 'null']
        starts_at:
          type: [string, 'null']
          format: date-time
        score:
          type: number
        profile:
          $ref: '#/components/schemas/ProfileSummary'
        avatar_url:
          type: [string, 'null']""")

s = s.replace("""        state:
          type: string
          enum: [open, in_review, closed]
        priority:
          type: string
          enum: [low, normal, high, urgent]""", """        state:
          type: string
          enum: [open, investigating, awaiting_information, resolved, closed]
        priority:
          type: integer
          minimum: 1
          maximum: 5""")
s = s.replace("""        status:
          type: string
          enum: [received, under_review, actioned, no_action, appealed]""", """        status:
          type: string
          enum: [open, triaged, resolved, dismissed]""")

paths = r'''  /v1/notifications/unread-count:
    get:
      tags: [Notifications]
      operationId: getUnreadNotificationCount
      summary: Unread in-app notification count
      responses:
        '200':
          description: Unread count
          content:
            application/json:
              schema:
                type: object
                required: [unread]
                properties:
                  unread: {type: integer, minimum: 0}
        default:
          $ref: '#/components/responses/Problem'

  /v1/notifications/{notificationId}/deliveries:
    get:
      tags: [Notifications]
      operationId: getNotificationDeliveries
      summary: Delivery state for a notification owned by the caller
      parameters:
        - name: notificationId
          in: path
          required: true
          schema: {type: string, format: uuid}
      responses:
        '200':
          description: Delivery log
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
                      required: [channel, state, attempts, deliver_after]
                      properties:
                        channel: {type: string, enum: [in_app, push, email]}
                        state: {type: string, enum: [pending, sent, failed, suppressed]}
                        attempts: {type: integer}
                        provider_reference: {type: [string, 'null']}
                        last_error: {type: [string, 'null']}
                        deliver_after: {type: string, format: date-time}
        default:
          $ref: '#/components/responses/Problem'

  /v1/safety/trusted-contacts:
    get:
      tags: [Moderation]
      operationId: listTrustedContacts
      summary: The caller's optional meetup trusted contacts
      responses:
        '200':
          description: Trusted contacts
          content:
            application/json:
              schema:
                type: object
                required: [data]
                properties:
                  data:
                    type: array
                    items: {$ref: '#/components/schemas/TrustedContact'}
        default:
          $ref: '#/components/responses/Problem'
    post:
      tags: [Moderation]
      operationId: createTrustedContact
      summary: Add a trusted contact (no automatic messaging)
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [name]
              properties:
                name: {type: string, maxLength: 120}
                relationship: {type: string, maxLength: 80}
                email: {type: string, format: email}
                phone: {type: string}
      responses:
        '201':
          description: Contact created
          content:
            application/json:
              schema: {$ref: '#/components/schemas/TrustedContact'}
        default:
          $ref: '#/components/responses/Problem'

  /v1/safety/trusted-contacts/{contactId}:
    delete:
      tags: [Moderation]
      operationId: deleteTrustedContact
      summary: Remove a trusted contact
      parameters:
        - name: contactId
          in: path
          required: true
          schema: {type: string, format: uuid}
      responses:
        '204': {description: Removed}
        default:
          $ref: '#/components/responses/Problem'

  /v1/events/{eventId}/safety-share:
    get:
      tags: [Moderation]
      operationId: getEventSafetyShare
      summary: Whether the caller has an active safety share for an event
      parameters:
        - name: eventId
          in: path
          required: true
          schema: {type: string, format: uuid}
      responses:
        '200':
          description: Safety share state
          content:
            application/json:
              schema:
                type: object
                required: [shared]
                properties:
                  shared: {type: boolean}
                  id: {type: string, format: uuid}
                  trusted_contact_id: {type: string, format: uuid}
                  trusted_contact_name: {type: string}
                  shared_at: {type: string, format: date-time}
        default:
          $ref: '#/components/responses/Problem'
    post:
      tags: [Moderation]
      operationId: shareEventSafety
      summary: Share static event details with a trusted contact
      parameters:
        - name: eventId
          in: path
          required: true
          schema: {type: string, format: uuid}
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [trusted_contact_id]
              properties:
                trusted_contact_id: {type: string, format: uuid}
      responses:
        '201':
          description: Share prepared; no live location is exposed
          content:
            application/json:
              schema: {type: object, additionalProperties: true}
        default:
          $ref: '#/components/responses/Problem'
    delete:
      tags: [Moderation]
      operationId: revokeEventSafetyShare
      summary: Revoke an event safety share
      parameters:
        - name: eventId
          in: path
          required: true
          schema: {type: string, format: uuid}
      responses:
        '204': {description: Revoked}
        default:
          $ref: '#/components/responses/Problem'

  /v1/appeals:
    get:
      tags: [Moderation]
      operationId: listMyAppeals
      summary: The caller's moderation appeals
      responses:
        '200':
          description: Appeals
          content:
            application/json:
              schema:
                type: object
                required: [data]
                properties:
                  data:
                    type: array
                    items: {$ref: '#/components/schemas/Appeal'}
        default:
          $ref: '#/components/responses/Problem'
    post:
      tags: [Moderation]
      operationId: createAppeal
      summary: Appeal an enforcement decision against the caller
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [decision_id, body]
              properties:
                decision_id: {type: string, format: uuid}
                body: {type: string, minLength: 10, maxLength: 4000}
      responses:
        '201':
          description: Appeal submitted
          content:
            application/json:
              schema: {$ref: '#/components/schemas/Appeal'}
        default:
          $ref: '#/components/responses/Problem'

  /v1/privacy/requests:
    get:
      tags: [Moderation]
      operationId: listMyPrivacyRequests
      summary: The caller's privacy and regulatory requests
      responses:
        '200':
          description: Privacy requests
          content:
            application/json:
              schema:
                type: object
                required: [data]
                properties:
                  data:
                    type: array
                    items: {$ref: '#/components/schemas/PrivacyRequest'}
        default:
          $ref: '#/components/responses/Problem'
    post:
      tags: [Moderation]
      operationId: createPrivacyRequest
      summary: Submit a privacy request while signed in
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [kind, body]
              properties:
                kind:
                  type: string
                  enum: [access, correction, erasure, portability, objection, restriction, complaint, other]
                body: {type: string, minLength: 10, maxLength: 8000}
      responses:
        '202':
          description: Request accepted
          content:
            application/json:
              schema: {type: object, additionalProperties: true}
        default:
          $ref: '#/components/responses/Problem'

  /v1/privacy/requests/public:
    post:
      tags: [Moderation]
      operationId: createPublicPrivacyRequest
      summary: Public privacy complaint/request endpoint required for store compliance
      security: []
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [kind, body, contact_email]
              properties:
                kind:
                  type: string
                  enum: [access, correction, erasure, portability, objection, restriction, complaint, other]
                body: {type: string, minLength: 10, maxLength: 8000}
                contact_email: {type: string, format: email}
      responses:
        '202':
          description: Request accepted without revealing account existence
          content:
            application/json:
              schema: {type: object, additionalProperties: true}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/reports:
    get:
      tags: [Administration]
      operationId: listReports
      summary: Report queue (staff realm)
      security:
        - staffBearer: []
      parameters:
        - name: status
          in: query
          schema: {type: string, enum: [open, triaged, resolved, dismissed]}
        - name: target_type
          in: query
          schema: {type: string}
        - $ref: '#/components/parameters/Cursor'
        - $ref: '#/components/parameters/Limit'
      responses:
        '200':
          description: Reports
          content:
            application/json:
              schema:
                type: object
                required: [data, page]
                properties:
                  data: {type: array, items: {$ref: '#/components/schemas/Report'}}
                  page: {$ref: '#/components/schemas/Page'}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/reports/{reportId}/triage:
    post:
      tags: [Administration]
      operationId: triageReport
      summary: Open a moderation case from a report (audited)
      security:
        - staffBearer: []
      parameters:
        - name: reportId
          in: path
          required: true
          schema: {type: string, format: uuid}
      requestBody:
        content:
          application/json:
            schema:
              type: object
              properties:
                priority: {type: integer, minimum: 1, maximum: 5}
                subject_user_id: {type: string, format: uuid}
                summary: {type: string, maxLength: 2000}
      responses:
        '201':
          description: Case opened
          content:
            application/json:
              schema: {$ref: '#/components/schemas/ModerationCase'}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/cases/{caseId}:
    get:
      tags: [Administration]
      operationId: getModerationCase
      summary: Case detail, evidence, notes, decisions, enforcement and appeals
      security:
        - staffBearer: []
      parameters:
        - name: caseId
          in: path
          required: true
          schema: {type: string, format: uuid}
      responses:
        '200':
          description: Case
          content:
            application/json:
              schema: {$ref: '#/components/schemas/ModerationCase'}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/cases/{caseId}/assign:
    post:
      tags: [Administration]
      operationId: assignModerationCase
      summary: Assign a case to a staff member (audited)
      security:
        - staffBearer: []
      parameters:
        - name: caseId
          in: path
          required: true
          schema: {type: string, format: uuid}
      requestBody:
        content:
          application/json:
            schema:
              type: object
              properties:
                staff_id: {type: string, format: uuid}
      responses:
        '201':
          description: Case
          content:
            application/json:
              schema: {$ref: '#/components/schemas/ModerationCase'}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/cases/{caseId}/notes:
    post:
      tags: [Administration]
      operationId: addModerationCaseNote
      summary: Add an investigation note (audited)
      security:
        - staffBearer: []
      parameters:
        - name: caseId
          in: path
          required: true
          schema: {type: string, format: uuid}
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [body]
              properties:
                body: {type: string, minLength: 1, maxLength: 4000}
      responses:
        '201':
          description: Case
          content:
            application/json:
              schema: {$ref: '#/components/schemas/ModerationCase'}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/enforcements/{enforcementId}/revoke:
    post:
      tags: [Administration]
      operationId: revokeEnforcement
      summary: Revoke an enforcement action (audited)
      security:
        - staffBearer: []
      parameters:
        - name: enforcementId
          in: path
          required: true
          schema: {type: string, format: uuid}
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [reason]
              properties:
                reason: {type: string, maxLength: 1000}
      responses:
        '200':
          description: Enforcement revoked
          content:
            application/json:
              schema: {type: object, additionalProperties: true}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/appeals:
    get:
      tags: [Administration]
      operationId: listAppeals
      summary: Appeal queue (staff realm)
      security:
        - staffBearer: []
      parameters:
        - name: state
          in: query
          schema: {type: string, enum: [open, under_review, granted, denied, withdrawn]}
      responses:
        '200':
          description: Appeals
          content:
            application/json:
              schema:
                type: object
                required: [data]
                properties:
                  data: {type: array, items: {$ref: '#/components/schemas/Appeal'}}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/privacy-requests:
    get:
      tags: [Administration]
      operationId: listPrivacyRequests
      summary: Privacy/regulatory request queue (staff realm)
      security:
        - staffBearer: []
      parameters:
        - name: status
          in: query
          schema: {type: string, enum: [open, verifying, in_progress, resolved, rejected]}
        - $ref: '#/components/parameters/Cursor'
        - $ref: '#/components/parameters/Limit'
      responses:
        '200':
          description: Privacy requests
          content:
            application/json:
              schema:
                type: object
                required: [data, page]
                properties:
                  data: {type: array, items: {$ref: '#/components/schemas/PrivacyRequest'}}
                  page: {$ref: '#/components/schemas/Page'}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/privacy-requests/{requestId}:
    post:
      tags: [Administration]
      operationId: updatePrivacyRequest
      summary: Update a privacy request (audited)
      security:
        - staffBearer: []
      parameters:
        - name: requestId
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
                status: {type: string, enum: [verifying, in_progress, resolved, rejected]}
                assigned_staff_id: {type: string, format: uuid}
                resolution: {type: string, maxLength: 4000}
      responses:
        '200':
          description: Updated
          content:
            application/json:
              schema: {type: object, additionalProperties: true}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/feature-flags:
    get:
      tags: [Administration]
      operationId: listFeatureFlags
      summary: Feature flags and rollout controls (staff realm)
      security:
        - staffBearer: []
      responses:
        '200':
          description: Flags
          content:
            application/json:
              schema:
                type: object
                required: [data]
                properties:
                  data: {type: array, items: {$ref: '#/components/schemas/FeatureFlag'}}
        default:
          $ref: '#/components/responses/Problem'

  /v1/admin/feature-flags/{key}:
    patch:
      tags: [Administration]
      operationId: updateFeatureFlag
      summary: Change a feature flag (admin only, audited)
      security:
        - staffBearer: []
      parameters:
        - name: key
          in: path
          required: true
          schema: {type: string, pattern: '^[a-z0-9]+(\.[a-z0-9_]+)+$'}
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              properties:
                enabled: {type: boolean}
                rollout_percent: {type: integer, minimum: 0, maximum: 100}
                owner: {type: string, maxLength: 200}
      responses:
        '200':
          description: Flag
          content:
            application/json:
              schema: {$ref: '#/components/schemas/FeatureFlag'}
        default:
          $ref: '#/components/responses/Problem'

'''
idx = s.index('components:\n')
s = s[:idx] + paths + s[idx:]

s += r'''
    DiscoveryItem:
      type: object
      required: [id, title, deep_link, reasons]
      properties:
        id: {type: string}
        title: {type: string}
        subtitle: {type: [string, 'null']}
        deep_link: {type: string}
        city: {type: [string, 'null']}
        country_code: {type: [string, 'null']}
        distance_km: {type: [number, 'null']}
        reasons: {type: array, items: {type: string}}
        member_count: {type: integer}
        profile: {$ref: '#/components/schemas/ProfileSummary'}

    TrustedContact:
      type: object
      required: [id, name, consent_confirmed, created_at]
      properties:
        id: {type: string, format: uuid}
        name: {type: string}
        relationship: {type: [string, 'null']}
        email: {type: [string, 'null']}
        phone: {type: [string, 'null']}
        consent_confirmed: {type: boolean}
        created_at: {type: string, format: date-time}

    Appeal:
      type: object
      required: [id, decision_id, body, state, created_at]
      properties:
        id: {type: string, format: uuid}
        decision_id: {type: string, format: uuid}
        body: {type: string}
        state: {type: string, enum: [open, under_review, granted, denied, withdrawn]}
        created_at: {type: string, format: date-time}
        resolved_at: {type: [string, 'null'], format: date-time}

    PrivacyRequest:
      type: object
      required: [id, kind, status, due_at, created_at]
      properties:
        id: {type: string, format: uuid}
        kind: {type: string}
        status: {type: string, enum: [open, verifying, in_progress, resolved, rejected]}
        resolution: {type: [string, 'null']}
        due_at: {type: string, format: date-time}
        resolved_at: {type: [string, 'null'], format: date-time}
        created_at: {type: string, format: date-time}

    FeatureFlag:
      type: object
      required: [key, enabled, rollout_percent, owner]
      properties:
        key: {type: string}
        enabled: {type: boolean}
        rollout_percent: {type: integer, minimum: 0, maximum: 100}
        owner: {type: string}
        updated_at: {type: string, format: date-time}
'''
p.write_text(s)
print('contract patched')
