import { durationFields } from "./phase-duration";
export type FieldSpec = {label:string;type:"text"|"number"|"boolean"|"date"|"tags"|"refs"|"choice"|"account";targets?:string[];options?:string[]};
export type RecordSpec = {section:string;label:string;fields:Record<string,FieldSpec>};
export const RECORDS: Record<string,RecordSpec> = {
  "reference": {
    "section": "background",
    "label": "Literature reference",
    "fields": {
      "citation": {
        "label": "Citation",
        "type": "text"
      },
      "url": {
        "label": "DOI or URL",
        "type": "text"
      }
    }
  },
  "question": {
    "section": "questions",
    "label": "Research question",
    "fields": {
      "classification": {
        "label": "Classification",
        "type": "tags"
      },
      "question": {
        "label": "Question",
        "type": "text"
      },
      "designs": {
        "label": "Design components",
        "type": "refs",
        "targets": [
          "design"
        ]
      }
    }
  },
  "hypothesis": {
    "section": "questions",
    "label": "Hypothesis",
    "fields": {
      "questions": {
        "label": "Research questions",
        "type": "refs",
        "targets": [
          "question"
        ]
      },
      "hypothesis": {
        "label": "Hypothesis",
        "type": "text"
      },
      "classification": {
        "label": "Classification",
        "type": "tags"
      }
    }
  },
  "design": {
    "section": "design",
    "label": "Design component",
    "fields": {
      "classification": {
        "label": "Design tags",
        "type": "tags"
      },
      "setting": {
        "label": "Setting",
        "type": "text"
      },
      "units": {
        "label": "Research units",
        "type": "refs",
        "targets": [
          "unit"
        ]
      },
      "conditions": {
        "label": "Conditions or groups",
        "type": "refs",
        "targets": [
          "condition"
        ]
      },
      "exposures": {
        "label": "Interventions or exposures",
        "type": "refs",
        "targets": [
          "exposure"
        ]
      },
      "phases": {
        "label": "Study phases",
        "type": "refs",
        "targets": [
          "phase"
        ]
      }
    }
  },
  "unit": {
    "section": "design",
    "label": "Research unit",
    "fields": {
      "parent": {
        "label": "Higher-level units",
        "type": "refs",
        "targets": [
          "unit"
        ]
      },
      "description": {
        "label": "Description",
        "type": "text"
      }
    }
  },
  "condition": {
    "section": "design",
    "label": "Condition or group",
    "fields": {
      "description": {
        "label": "Description",
        "type": "text"
      },
      "exposures": {
        "label": "Interventions or exposures",
        "type": "refs",
        "targets": [
          "exposure"
        ]
      }
    }
  },
  "exposure": {
    "section": "design",
    "label": "Intervention or exposure",
    "fields": {
      "description": {
        "label": "Description",
        "type": "text"
      }
    }
  },
  "phase": {
    "section": "design",
    "label": "Study phase",
    "fields": {
      ...durationFields,
      "description": {
        "label": "Timing or description",
        "type": "text"
      }
    }
  },
  "population": {
    "section": "population",
    "label": "Population or cohort",
    "fields": {
      "units": {
        "label": "Research units",
        "type": "refs",
        "targets": [
          "unit"
        ]
      },
      "description": {
        "label": "Population description",
        "type": "text"
      },
      "inclusion": {
        "label": "Inclusion criteria",
        "type": "text"
      },
      "exclusion": {
        "label": "Exclusion criteria",
        "type": "text"
      },
      "start": {
        "label": "Recruitment start",
        "type": "date"
      },
      "end": {
        "label": "Recruitment end",
        "type": "date"
      },
      "designs": {
        "label": "Design components",
        "type": "refs",
        "targets": [
          "design"
        ]
      }
    }
  },
  "sample": {
    "section": "population",
    "label": "Sample size target",
    "fields": {
      "population": {
        "label": "Population",
        "type": "refs",
        "targets": [
          "population"
        ]
      },
      "unit": {
        "label": "Unit type",
        "type": "refs",
        "targets": [
          "unit"
        ]
      },
      "target": {
        "label": "Target sample size",
        "type": "number"
      },
      "rationale": {
        "label": "Sample size rationale",
        "type": "text"
      }
    }
  },
  "member": {
    "section": "team",
    "label": "Planned team member",
    "fields": {
      "roles": {
        "label": "Research roles",
        "type": "tags"
      },
      "responsibilities": {
        "label": "Responsibilities",
        "type": "text"
      },
      "contact": {
        "label": "Contact or username",
        "type": "text"
      },
      "account": {
        "label": "Linked Study member",
        "type": "account"
      }
    }
  },
  "assignment": {
    "section": "assignment",
    "label": "Assignment plan",
    "fields": {
      "purpose": {
        "label": "Purpose",
        "type": "text"
      },
      "units": {
        "label": "Assignment units",
        "type": "refs",
        "targets": [
          "unit"
        ]
      },
      "destinations": {
        "label": "Destinations",
        "type": "refs",
        "targets": [
          "condition",
          "member"
        ]
      },
      "otherDestinations": {
        "label": "Other destinations",
        "type": "text"
      },
      "method": {
        "label": "Assignment method",
        "type": "tags"
      },
      "ratio": {
        "label": "Allocation ratio",
        "type": "text"
      },
      "strata": {
        "label": "Stratification variables and rules",
        "type": "text"
      },
      "designs": {
        "label": "Design components",
        "type": "refs",
        "targets": [
          "design"
        ]
      }
    }
  },
  "stratum": {
    "section": "assignment",
    "label": "Assignment stratum",
    "fields": {
      "plans": {
        "label": "Assignment plans",
        "type": "refs",
        "targets": [
          "assignment"
        ]
      },
      "capacity": {
        "label": "Capacity",
        "type": "number"
      },
      "criteria": {
        "label": "Stratum definition",
        "type": "text"
      },
      "allocation": {
        "label": "Allocation targets",
        "type": "text"
      }
    }
  },
  "variable": {
    "section": "collection",
    "label": "Research variable",
    "fields": {
      "classification": {
        "label": "Classification",
        "type": "tags"
      },
      "units": {
        "label": "Research units",
        "type": "refs",
        "targets": [
          "unit"
        ]
      },
      "definition": {
        "label": "Definition",
        "type": "text"
      },
      "scale": {
        "label": "Scale or coding",
        "type": "text"
      }
    }
  },
  "outcome": {
    "section": "collection",
    "label": "Outcome",
    "fields": {
      "priority": {
        "label": "Outcome priority",
        "type": "choice",
        "options": [
          "Primary",
          "Secondary",
          "Other"
        ]
      },
      "variables": {
        "label": "Variables",
        "type": "refs",
        "targets": [
          "variable"
        ]
      },
      "units": {
        "label": "Research units",
        "type": "refs",
        "targets": [
          "unit"
        ]
      },
      "definition": {
        "label": "Outcome definition",
        "type": "text"
      },
      "designs": {
        "label": "Design components",
        "type": "refs",
        "targets": [
          "design"
        ]
      }
    }
  },
  "instrument": {
    "section": "collection",
    "label": "Instrument",
    "fields": {
      "description": {
        "label": "Description",
        "type": "text"
      },
      "version": {
        "label": "Instrument version or external reference",
        "type": "text"
      },
      "scoring": {
        "label": "Scoring procedure",
        "type": "text"
      }
    }
  },
  "occasion": {
    "section": "collection",
    "label": "Assessment occasion",
    "fields": {
      "phases": {
        "label": "Study phases",
        "type": "refs",
        "targets": [
          "phase"
        ]
      },
      "assessmentAnchor": {"label": "Schedule from", "type": "choice", "options": ["Planned start", "Planned end", "Actual start", "Actual end"]},
      "offsetDays": {"label": "Offset in calendar days", "type": "number"},
      "timing": {
        "label": "Timing",
        "type": "text"
      }
    }
  },
  "measurement": {
    "section": "collection",
    "label": "Measurement plan",
    "fields": {
      "outcomes": {
        "label": "Outcomes",
        "type": "refs",
        "targets": [
          "outcome"
        ]
      },
      "variables": {
        "label": "Variables",
        "type": "refs",
        "targets": [
          "variable"
        ]
      },
      "instruments": {
        "label": "Instruments",
        "type": "refs",
        "targets": [
          "instrument"
        ]
      },
      "occasions": {
        "label": "Assessment occasions",
        "type": "refs",
        "targets": [
          "occasion"
        ]
      },
      "units": {
        "label": "Research units",
        "type": "refs",
        "targets": [
          "unit"
        ]
      },
      "procedures": {
        "label": "Collection procedures",
        "type": "text"
      },
      "designs": {
        "label": "Design components",
        "type": "refs",
        "targets": [
          "design"
        ]
      }
    }
  },
  "protection": {
    "section": "blinding",
    "label": "Protection specification",
    "fields": {
      "members": {
        "label": "Planned team members",
        "type": "refs",
        "targets": [
          "member"
        ]
      },
      "roles": {
        "label": "Research roles",
        "type": "tags"
      },
      "information": {
        "label": "Information to conceal",
        "type": "text"
      },
      "disclosure": {
        "label": "Disclosure conditions",
        "type": "text"
      },
      "analysisLock": {
        "label": "Analysis lock required",
        "type": "boolean"
      },
      "independentAuthorization": {
        "label": "Independent authorization",
        "type": "boolean"
      }
    }
  },
  "analysis": {
    "section": "analysis",
    "label": "Analysis specification",
    "fields": {
      "questions": {
        "label": "Research questions",
        "type": "refs",
        "targets": [
          "question"
        ]
      },
      "hypotheses": {
        "label": "Hypotheses",
        "type": "refs",
        "targets": [
          "hypothesis"
        ]
      },
      "outcomes": {
        "label": "Outcomes",
        "type": "refs",
        "targets": [
          "outcome"
        ]
      },
      "variables": {
        "label": "Variables and covariates",
        "type": "refs",
        "targets": [
          "variable"
        ]
      },
      "populations": {
        "label": "Populations",
        "type": "refs",
        "targets": [
          "population"
        ]
      },
      "conditions": {
        "label": "Conditions",
        "type": "refs",
        "targets": [
          "condition"
        ]
      },
      "occasions": {
        "label": "Assessment occasions",
        "type": "refs",
        "targets": [
          "occasion"
        ]
      },
      "classification": {
        "label": "Classification",
        "type": "tags"
      },
      "estimand": {
        "label": "Estimand or target quantity",
        "type": "text"
      },
      "contrast": {
        "label": "Contrast",
        "type": "text"
      },
      "method": {
        "label": "Analysis method",
        "type": "tags"
      },
      "threshold": {
        "label": "Decision threshold",
        "type": "text"
      },
      "model": {
        "label": "Model specification",
        "type": "text"
      },
      "missing": {
        "label": "Missing data procedure",
        "type": "text"
      },
      "sensitivity": {
        "label": "Sensitivity analyses",
        "type": "text"
      },
      "designs": {
        "label": "Design components",
        "type": "refs",
        "targets": [
          "design"
        ]
      }
    }
  },
  "approval": {
    "section": "ethics",
    "label": "Ethics or governance record",
    "fields": {
      "organization": {
        "label": "Organization",
        "type": "text"
      },
      "status": {
        "label": "Status",
        "type": "tags"
      },
      "reference": {
        "label": "Reference",
        "type": "text"
      },
      "date": {
        "label": "Date",
        "type": "date"
      }
    }
  },
  "output": {
    "section": "reporting",
    "label": "Planned output or registration",
    "fields": {
      "classification": {
        "label": "Output type",
        "type": "tags"
      },
      "audience": {
        "label": "Audience or destination",
        "type": "text"
      },
      "reference": {
        "label": "Registration or reporting reference",
        "type": "text"
      },
      "sharing": {
        "label": "Sharing intentions",
        "type": "text"
      }
    }
  }
};
