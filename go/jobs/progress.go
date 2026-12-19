// @file progress.go
// @description Progress of running jobs, kept in memory: a job reports done/total items and GET /api/jobs/{id} shows it.
// Used by: long jobs (handlers call SetProgress: Drift's copies, Harbour's exports), routes.go.
//
// Progress is not persisted. A job that runs inside one transaction (a copy) has nothing committed to show until it
// finishes, and a restart reruns the job from the start anyway.
package jobs

// Progress is how far a running job has come.
type Progress struct {
	Done  int `json:"done"`
	Total int `json:"total"`
}

// SetProgress records the progress of a job. Safe to call from the handler's goroutine while requests read it.
func (m *Manager) SetProgress(jobID string, done, total int) {
	m.progress.Store(jobID, Progress{Done: done, Total: total})
}

// ProgressOf returns the last reported progress of a job, if it reported any.
func (m *Manager) ProgressOf(jobID string) (Progress, bool) {
	v, ok := m.progress.Load(jobID)
	if !ok {
		return Progress{}, false
	}
	p, _ := v.(Progress)
	return p, true
}

// forget drops the progress of a finished job.
func (m *Manager) forget(jobID string) { m.progress.Delete(jobID) }
