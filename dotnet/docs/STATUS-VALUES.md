# ShareBizz status values

Use only these labels. Do not invent alternatives such as Success, Failed, Inactive, or Pending Payment for these columns.

`Expired on date` and `Paid on date` include the real date, for example `Expired on 12 Oct 2026` and `Paid on 12 Oct 2026`. Every page, email, and invoice uses `14 Dec 2026`.

## DB Profile Status

- Active
- Suspended
- Expired on date

## Commission Status

- Not Eligible
- Eligible
- Rejected

## SB Payment Details

- Pending
- Paid on date
- Rejected

## User Status

- Active
- InActive

## Coupon Status

- Active
- InActive
- Expired

The admin chooses only Active or InActive. A coupon shows Expired automatically once its validity date has passed.

## Plan Commission Status

- Active
- InActive

Only Active terms are used for the referrer's sign-up earning.

## Uploaded file

- Current
- Replaced

Current is the file in use. Replaced is an older verification file still stored after a newer upload. A replaced profile photo is deleted from storage, so it is removed from this list.

## Onboarding stage

- Account only
- Payment due
- Features
- Document verification
- Waiting for review
- Approved
- Ready to sell

Existing accounts are set to Ready to sell. New SB Users and membership partners start at Payment due.

## Payout status

One status for each partner and payout cycle, stored on the payout invoice. Every change is kept in `payout_status_events` with the time, the person who acted, and the reason.

Main sequence:

- Commission Calculated
- Eligibility Verified
- Document Preview Generated
- Pending Internal Approval
- Internal Approved
- Awaiting Partner Approval
- Partner Approved
- Document Issued
- Pending Final Admin Approval
- Final Approved
- Payout Scheduled
- Payment Processing
- Paid Successfully

Exception statuses:

- On Hold
- Rejected
- Correction Required
- Awaiting Partner Resubmission
- Postponed to Next Cycle
- Payment Failed
- Cancelled / Voided

The partner approves the document. That issues it and waits for final finance approval. It does not mark the commission paid. Payment is recorded only after the payout is scheduled, and a paid commission is not deleted if a refund arrives later.

The earning link `PayoutAcceptance` stays one of Awaiting acceptance, Accepted, or Processed. The partner screen shows the payout status above, not those three labels.

## Document verification

Shown on the Document Verification page. Stored values stay short so existing rows keep working.

- Not Submitted (`pending`, or no row)
- Submitted for Verification (`submitted`, `pending review`)
- Under Review (`under review`)
- Approved (`approved`, `verified`)
- Correction Required (`resubmission`, `correction required`)
- Rejected (`rejected`)

Submitting the form does not approve the user. Approval is a separate review decision. A review decision of Correction Required is stored as `resubmission`.
