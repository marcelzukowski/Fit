## ADDED Requirements

### Requirement: Private sources and verified writes

Fit SHALL use three distinct private Google Sheets roles and SHALL verify a cloud write by reading the affected rows.

#### Scenario: An opaque write failure

- **WHEN** Google does not confirm a pending change
- **THEN** Fit leaves the operation available and checks current data before a retry.

#### Scenario: Recipe source is read-only

- **WHEN** a user customizes a meal sourced from a recipe
- **THEN** Fit updates the diary snapshot and the original recipe stays read-only.

### Requirement: Daily training identity

Fit SHALL use a single date in Europe/Warsaw and distinct histories for each variant.

#### Scenario: Another session already exists

- **WHEN** a new plan session targets an occupied date
- **THEN** Fit detects the prior session without creating another entry.

### Requirement: Weight from measured dates

Fit SHALL display actual measurements and a rolling mean from seven consecutive records.

#### Scenario: Dates are missing between measurements

- **WHEN** seven measured weights span more than seven dates
- **THEN** Fit computes the mean from the seven observed weights.
