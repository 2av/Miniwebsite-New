import type { Dispatch, FormEvent, SetStateAction } from 'react'
import { TablePagination } from '@/components/table'
import {
  FOLLOWUP_METHODS,
  TEAM_STATUS,
  dash,
  type CustomerRow,
  type FollowupRow,
} from '@/features/portal/customerManagerModel'

export function CustomerFollowupModal({
  setFollowupOpen,
  followupCustomer,
  saveFollowup,
  fuForm,
  setFuForm,
  followups,
  pagedFollowups,
  followupPager,
}: {
  setFollowupOpen: Dispatch<SetStateAction<boolean>>
  followupCustomer: CustomerRow | null
  saveFollowup: (event: FormEvent) => void
  fuForm: { followupDatetime: string; followupMethod: string; followupStatus: string; followupComments: string }
  setFuForm: Dispatch<SetStateAction<{ followupDatetime: string; followupMethod: string; followupStatus: string; followupComments: string }>>
  followups: FollowupRow[]
  pagedFollowups: FollowupRow[]
  followupPager: { showPager: boolean; page: number; pageSize: number; setPage: (page: number) => void; setPageSize: (size: number) => void }
}) {
  if (!(followupCustomer)) return null
  return (
        <div className="mw-modal mw-modal-light is-open" role="dialog" aria-modal>
          <div className="mw-modal-backdrop" onClick={() => setFollowupOpen(false)} />
          <div className="mw-modal-panel mw-modal-lg">
            <div className="mw-modal-header">
              <div className="mw-modal-header-main">
                <div className="mw-modal-header-icon">
                  <i className="fa fa-clock" aria-hidden />
                </div>
                <div className="mw-modal-header-text-wrap">
                  <h2 className="mw-modal-title">Add Followup — {followupCustomer.customerName}</h2>
                </div>
              </div>
              <button type="button" className="mw-modal-close" onClick={() => setFollowupOpen(false)}>
                ×
              </button>
            </div>
            <form className="mw-modal-form" onSubmit={saveFollowup}>
              <div className="mw-modal-body">
                <div className="row g-3 mb-4">
                  <div className="col-md-6">
                    <label className="mw-label">Date &amp; Time <span className="req">*</span></label>
                    <input
                      type="datetime-local"
                      className="form-control mw-input"
                      required
                      value={fuForm.followupDatetime}
                      onChange={(e) => setFuForm((f) => ({ ...f, followupDatetime: e.target.value }))}
                    />
                  </div>
                  <div className="col-md-6">
                    <label className="mw-label">Followup Method <span className="req">*</span></label>
                    <select
                      className="form-select mw-input"
                      required
                      value={fuForm.followupMethod}
                      onChange={(e) => setFuForm((f) => ({ ...f, followupMethod: e.target.value }))}
                    >
                      {FOLLOWUP_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-md-6">
                    <label className="mw-label">Status <span className="req">*</span></label>
                    <select
                      className="form-select mw-input"
                      required
                      value={fuForm.followupStatus}
                      onChange={(e) => setFuForm((f) => ({ ...f, followupStatus: e.target.value }))}
                    >
                      {TEAM_STATUS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-12">
                    <label className="mw-label">Comments</label>
                    <textarea
                      className="form-control mw-input"
                      rows={2}
                      value={fuForm.followupComments}
                      onChange={(e) => setFuForm((f) => ({ ...f, followupComments: e.target.value }))}
                    />
                  </div>
                </div>

                <h3 className="mw-modal-section-title">Previous followups</h3>
                {followups.length === 0 ? (
                  <p className="mw-followup-empty-text">No followups yet.</p>
                ) : (
                  <div className="table-responsive">
                    <table className="table mw-followup-history-table">
                      <thead>
                        <tr>
                          <th>Date &amp; Time</th>
                          <th>Method</th>
                          <th>Status</th>
                          <th>Comments</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pagedFollowups.map((f) => (
                          <tr key={f.id}>
                            <td>{dash(f.followupDatetimeDisplay)}</td>
                            <td>{f.followupMethod}</td>
                            <td>{f.followupStatus}</td>
                            <td>{dash(f.comments)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {followupPager.showPager ? (
                      <TablePagination
                        total={followups.length}
                        page={followupPager.page}
                        pageSize={followupPager.pageSize}
                        onPageChange={followupPager.setPage}
                        onPageSizeChange={followupPager.setPageSize}
                      />
                    ) : null}
                  </div>
                )}
              </div>
              <div className="mw-modal-footer">
                <button type="button" className="mw-btn mw-btn-cancel" onClick={() => setFollowupOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="mw-btn mw-btn-accent">
                  Save Followup
                </button>
              </div>
            </form>
          </div>
        </div>
  )
}
