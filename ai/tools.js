'use strict';

// ============================================================
// [TECHNIQUE: Function Calling]
// Defines all 6 tools available to the AI.
// The model autonomously decides when to call these based on
// the conversation context.
// ============================================================
const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'create_ticket',
      description: 'Creates a new IT support ticket for the current user when an issue cannot be resolved through troubleshooting. Always try to resolve via KB search first.',
      parameters: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: 'Short, descriptive title for the ticket (max 100 characters)'
          },
          description: {
            type: 'string',
            description: 'Detailed issue description including symptoms and what has already been attempted'
          },
          category: {
            type: 'string',
            enum: ['hardware', 'software', 'network', 'account', 'other'],
            description: 'Issue category'
          },
          priority: {
            type: 'string',
            enum: ['low', 'medium', 'high', 'critical'],
            description: 'Priority: critical=system down/blocking all work, high=major impact on productivity, medium=moderate impact, low=minor or cosmetic'
          }
        },
        required: ['title', 'description', 'category', 'priority']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_ticket_status',
      description: 'Retrieves current status, priority, and full details of a specific support ticket by its ID.',
      parameters: {
        type: 'object',
        properties: {
          ticket_id: {
            type: 'string',
            description: 'The UUID of the ticket to look up'
          }
        },
        required: ['ticket_id']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'update_ticket',
      description: 'Updates the status of an existing ticket and/or adds resolution notes to it.',
      parameters: {
        type: 'object',
        properties: {
          ticket_id: {
            type: 'string',
            description: 'The UUID of the ticket to update'
          },
          status: {
            type: 'string',
            enum: ['open', 'in_progress', 'resolved', 'closed'],
            description: 'New status to set for the ticket'
          },
          notes: {
            type: 'string',
            description: 'Additional resolution notes or comments to add to the ticket'
          }
        },
        required: ['ticket_id']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'list_user_tickets',
      description: "Lists all support tickets submitted by the current user, optionally filtered by status.",
      parameters: {
        type: 'object',
        properties: {
          status_filter: {
            type: 'string',
            enum: ['all', 'open', 'in_progress', 'resolved', 'closed'],
            description: 'Filter by status. Use "all" to see every ticket regardless of status.'
          }
        }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'search_knowledge_base',
      description: 'Searches the IT knowledge base for documented solutions to common problems. Always search here before suggesting a ticket.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'The problem, symptom, or error message to search for'
          },
          category: {
            type: 'string',
            enum: ['hardware', 'software', 'network', 'account', 'other', 'any'],
            description: 'Optional category filter. Use "any" for a broad search.'
          }
        },
        required: ['query']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'check_system_status',
      description: 'Checks whether a specific company service has any known outages or degraded performance. Check this when a user reports a service is not working.',
      parameters: {
        type: 'object',
        properties: {
          service_name: {
            type: 'string',
            description: 'Name of the service to check. Available: Email, VPN, Slack, Teams, GitHub, Jira, Zoom, SharePoint'
          }
        },
        required: ['service_name']
      }
    }
  }
];

module.exports = { TOOLS };
