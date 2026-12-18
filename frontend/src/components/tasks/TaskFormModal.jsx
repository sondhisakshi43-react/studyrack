import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useTasks } from '../../context/TasksContext';
import { localDateString, taskDay } from '../../lib/utils';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Field, Input, Select, Textarea } from '../ui/Form';
import { InlineError } from '../ui/Feedback';

const EMPTY = { title: '', date: localDateString(), durationMinutes: 60, topic: '', type: 'study', status: 'pending', description: '' };

export function TaskFormModal({ open, onClose, task }) {
  const { create, update } = useTasks();
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setForm(task ? { ...EMPTY, ...task, date: taskDay(task.date) } : { ...EMPTY, date: localDateString() });
  }, [open, task]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return setError('Give the task a title.');
    setSaving(true);
    setError('');
    const body = {
      title: form.title.trim(),
      date: form.date,
      durationMinutes: Number(form.durationMinutes),
      topic: form.topic,
      type: form.type,
      description: form.description,
    };
    try {
      if (task) await update(task.id, { ...body, status: form.status });
      else await create(body);
      toast.success(task ? 'Task updated' : 'Task added');
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={task ? 'Edit task' : 'Add study task'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={saving}>
            {task ? 'Save changes' : 'Add task'}
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Title" className="sm:col-span-2">
          {(id) => <Input id={id} value={form.title} onChange={set('title')} placeholder="Revise Indian Polity — Fundamental Rights" />}
        </Field>
        <Field label="Date">{(id) => <Input id={id} type="date" value={form.date} onChange={set('date')} required />}</Field>
        <Field label="Duration (minutes)">
          {(id) => <Input id={id} type="number" min={5} max={600} step={5} value={form.durationMinutes} onChange={set('durationMinutes')} />}
        </Field>
        <Field label="Type">
          {(id) => (
            <Select id={id} value={form.type} onChange={set('type')}>
              <option value="study">Study</option>
              <option value="revision">Revision</option>
              <option value="practice">Practice</option>
              <option value="mock-test">Mock test</option>
            </Select>
          )}
        </Field>
        {task ? (
          <Field label="Status">
            {(id) => (
              <Select id={id} value={form.status} onChange={set('status')}>
                <option value="pending">Pending</option>
                <option value="done">Done</option>
                <option value="skipped">Skipped</option>
              </Select>
            )}
          </Field>
        ) : (
          <Field label="Topic">{(id) => <Input id={id} value={form.topic} onChange={set('topic')} placeholder="Polity" />}</Field>
        )}
        {task && (
          <Field label="Topic" className="sm:col-span-2">
            {(id) => <Input id={id} value={form.topic} onChange={set('topic')} />}
          </Field>
        )}
        <Field label="Notes" className="sm:col-span-2">
          {(id) => <Textarea id={id} rows={2} value={form.description} onChange={set('description')} />}
        </Field>
        <InlineError className="sm:col-span-2">{error}</InlineError>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
