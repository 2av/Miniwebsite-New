import type { Dispatch, FormEvent, SetStateAction } from 'react'
import {
  APPROACHED_FOR,
  FOLLOWUP_METHODS,
  LABEL_OPTS,
  type CustomerForm,
  type PageData,
} from '@/features/portal/customerManagerModel'

export function CustomerFormModal({
  open,
  expanded,
  setExpanded,
  setModalOpen,
  editId,
  saveCustomer,
  form,
  setForm,
  identityLocked,
  isTeam,
  page,
  showApproached,
  statusOpts,
  sourceOpts,
  saving,
}: {
  open: boolean
  expanded: boolean
  setExpanded: Dispatch<SetStateAction<boolean>>
  setModalOpen: Dispatch<SetStateAction<boolean>>
  editId: number | null
  saveCustomer: (event: FormEvent) => void
  form: CustomerForm
  setForm: Dispatch<SetStateAction<CustomerForm>>
  identityLocked: boolean
  isTeam: boolean
  page: PageData | null
  showApproached: boolean
  statusOpts: string[]
  sourceOpts: string[]
  saving: boolean
}) {
  if (!(open)) return null
  return (
        <div className={`mw-modal mw-modal-light is-open${expanded ? ' expanded-view' : ''}`} role="dialog" aria-modal>
          <div className="mw-modal-backdrop" onClick={() => setModalOpen(false)} />
          <div className={`mw-modal-panel ${expanded ? 'mw-modal-lg' : 'mw-modal-sm'}`}>
            <div className="mw-modal-header">
              <div className="mw-modal-header-main">
                <div className="mw-modal-header-icon">
                  <i className="fa fa-user-plus" aria-hidden />
                </div>
                <div className="mw-modal-header-text-wrap">
                  <h2 className="mw-modal-title">{editId ? 'Edit Customer' : 'Add Customer'}</h2>
                </div>
              </div>
              <button type="button" className="mw-modal-close" aria-label="Close" onClick={() => setModalOpen(false)}>
                ×
              </button>
            </div>
            <form className="mw-modal-form" onSubmit={saveCustomer}>
              <div className="mw-modal-body">
                <div className="row g-3">
                  <div className="col-md-6">
                    <label className="mw-label">Customer Name <span className="req">*</span></label>
                    <input
                      className="form-control mw-input"
                      required
                      readOnly={identityLocked}
                      value={form.customerName}
                      onChange={(e) => setForm((f) => ({ ...f, customerName: e.target.value }))}
                    />
                  </div>
                  <div className="col-md-6">
                    <label className="mw-label">Phone Number <span className="req">*</span></label>
                    <div className="phone-group d-flex gap-2">
                      <select className="form-select country-code-select" disabled aria-label="Country code" defaultValue="+91">
                        <option value="+91">+91</option>
                      </select>
                      <input
                        className="form-control mw-input phone-input"
                        required
                        readOnly={identityLocked}
                        value={form.phoneNumber}
                        onChange={(e) => setForm((f) => ({ ...f, phoneNumber: e.target.value.replace(/\D/g, '').slice(0, 12) }))}
                      />
                    </div>
                  </div>

                  {isTeam ? (
                    <>
                      <div className="col-md-6">
                        <label className="mw-label">Business Type</label>
                        <select
                          className="form-select mw-input"
                          value={form.businessType}
                          onChange={(e) => setForm((f) => ({ ...f, businessType: e.target.value }))}
                        >
                          <option value="">-- Select Primary Category --</option>
                          {(page?.businessTypeOptions || []).map((b) => (
                            <option key={b} value={b}>
                              {b}
                            </option>
                          ))}
                        </select>
                      </div>
                      {showApproached ? (
                        <div className="col-md-6">
                          <label className="mw-label">Approached For</label>
                          <select
                            className="form-select mw-input"
                            value={form.approachedFor}
                            onChange={(e) => setForm((f) => ({ ...f, approachedFor: e.target.value }))}
                          >
                            <option value="">-- Select --</option>
                            {APPROACHED_FOR.map((a) => (
                              <option key={a} value={a}>
                                {a}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : null}
                      <div className="col-md-6">
                        <label className="mw-label">Followed-Up Method</label>
                        <select
                          className="form-select mw-input"
                          value={form.followupMethod}
                          onChange={(e) => setForm((f) => ({ ...f, followupMethod: e.target.value }))}
                        >
                          <option value="">-- Select --</option>
                          {FOLLOWUP_METHODS.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                    </>
                  ) : (
                    <div className="col-md-6">
                      <label className="mw-label">Label</label>
                      <select
                        className="form-select mw-input"
                        value={form.labelTag}
                        onChange={(e) => setForm((f) => ({ ...f, labelTag: e.target.value }))}
                      >
                        {LABEL_OPTS.map((l) => (
                          <option key={l} value={l}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="col-md-6">
                    <label className="mw-label">Status</label>
                    <select
                      className="form-select mw-input"
                      value={form.status}
                      onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                    >
                      {statusOpts.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>

                  {!expanded && !isTeam ? (
                    <>
                      <div className="col-md-6">
                        <label className="mw-label">Source</label>
                        <select
                          className="form-select mw-input"
                          value={form.source}
                          onChange={(e) => setForm((f) => ({ ...f, source: e.target.value }))}
                        >
                          {sourceOpts.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-12">
                        <label className="mw-label">Comment</label>
                        <textarea
                          className="form-control mw-input"
                          rows={2}
                          value={form.comments}
                          onChange={(e) => setForm((f) => ({ ...f, comments: e.target.value }))}
                        />
                      </div>
                    </>
                  ) : null}

                  {expanded || isTeam ? (
                    <>
                      <div className="col-12">
                        <h3 className="mw-modal-section-title">Additional details</h3>
                      </div>
                      <div className="col-md-6">
                        <label className="mw-label">Source</label>
                        <select
                          className="form-select mw-input"
                          value={form.source}
                          onChange={(e) => setForm((f) => ({ ...f, source: e.target.value }))}
                        >
                          {sourceOpts.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-md-6">
                        <label className="mw-label">Email ID</label>
                        <input
                          type="email"
                          className="form-control mw-input"
                          value={form.emailId}
                          onChange={(e) => setForm((f) => ({ ...f, emailId: e.target.value }))}
                        />
                      </div>
                      <div className="col-md-6">
                        <label className="mw-label">Company Name</label>
                        <input
                          className="form-control mw-input"
                          value={form.companyName}
                          onChange={(e) => setForm((f) => ({ ...f, companyName: e.target.value }))}
                        />
                      </div>
                      <div className="col-md-6">
                        <label className="mw-label">Website</label>
                        <input
                          className="form-control mw-input"
                          value={form.website}
                          onChange={(e) => setForm((f) => ({ ...f, website: e.target.value }))}
                        />
                      </div>
                      <div className="col-12">
                        <label className="mw-label">Address</label>
                        <input
                          className="form-control mw-input"
                          value={form.addressLine1}
                          onChange={(e) => setForm((f) => ({ ...f, addressLine1: e.target.value }))}
                        />
                      </div>
                      <div className="col-12">
                        <label className="mw-label">Comment</label>
                        <textarea
                          className="form-control mw-input"
                          rows={2}
                          value={form.comments}
                          onChange={(e) => setForm((f) => ({ ...f, comments: e.target.value }))}
                        />
                      </div>
                    </>
                  ) : null}

                  {!isTeam && !editId ? (
                    <div className="col-12">
                      <button type="button" className="mw-modal-expand-trigger btn btn-link p-0" onClick={() => setExpanded((v) => !v)}>
                        {expanded ? 'Hide additional fields' : 'Show more fields'}
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
              <div className="mw-modal-footer">
                <button type="button" className="mw-btn mw-btn-cancel" onClick={() => setModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="mw-btn mw-btn-accent" disabled={saving}>
                  {saving ? 'Saving…' : editId ? 'Update' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
  )
}
