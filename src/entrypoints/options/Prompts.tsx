import { useEffect, useId, useRef } from 'react'
import { useToast } from '@/app/toast'
import { DEFAULT_PROMPTS, PROMPT_VARIABLES, type PromptKind, type PromptPreset } from '@/domain/prompts'

const KINDS: Record<PromptKind, string> = {
  'failing-build': 'A failing build',
  'all-comments': 'All active comments',
  conflicts: 'Merge conflicts',
  'one-comment': 'One comment',
  review: 'Reviewing the pull request',
}

export function Prompts({ prompts, onChange }: { prompts: PromptPreset[]; onChange: (prompts: PromptPreset[]) => void }) {
  const toast = useToast()
  const latest = useRef(prompts)
  useEffect(() => {
    latest.current = prompts
  }, [prompts])
  const reset = () => {
    onChange(DEFAULT_PROMPTS)
    toast({ text: 'Prompts reset to defaults', action: { label: 'Undo', run: () => onChange(prompts) } })
  }
  const remove = (prompt: PromptPreset, index: number) => {
    onChange(prompts.filter((other) => other !== prompt))
    const undo = () => onChange(latest.current.toSpliced(index, 0, prompt))
    toast({ text: `Removed "${prompt.label}"`, action: { label: 'Undo', run: undo } })
  }
  const add = () => onChange([...prompts, { id: crypto.randomUUID(), label: 'New prompt', kind: 'one-comment', template: '{{comment}}' }])
  return (
    <section>
      <div className="field-header">
        <h2>Prompts</h2>
        {JSON.stringify(prompts) !== JSON.stringify(DEFAULT_PROMPTS) && (
          <button type="button" className="link" onClick={reset}>
            Reset to defaults
          </button>
        )}
      </div>
      <p className="hint">The copy buttons on a pull request fill these in, ready to paste into a coding agent.</p>
      {prompts.map((prompt, index) => (
        <PromptEditor
          key={prompt.id}
          prompt={prompt}
          onChange={(next) => onChange(prompts.map((other) => (other.id === prompt.id ? next : other)))}
          onRemove={() => remove(prompt, index)}
        />
      ))}
      <button type="button" className="button" onClick={add}>
        Add prompt
      </button>
    </section>
  )
}

interface PromptEditorProps {
  prompt: PromptPreset
  onChange: (prompt: PromptPreset) => void
  onRemove: () => void
}

function PromptEditor({ prompt, onChange, onRemove }: PromptEditorProps) {
  const id = useId()
  const textarea = useRef<HTMLTextAreaElement>(null)
  const variables = PROMPT_VARIABLES[prompt.kind]
  const unknown = [...new Set([...prompt.template.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]!))].filter((name) => !variables.includes(name))
  const insert = (name: string) => {
    const field = textarea.current!
    const untouched = document.activeElement !== field && field.selectionEnd === 0
    if (untouched) field.setSelectionRange(field.value.length, field.value.length)
    field.focus()
    // Typed in through the browser, so Ctrl+Z takes it out again.
    document.execCommand('insertText', false, `{{${name}}}`)
  }
  return (
    <article aria-label={prompt.label || 'Prompt without a name'}>
      <div className="prompt-header">
        <div className="field">
          <label htmlFor={`${id}-label`}>Name</label>
          <input id={`${id}-label`} type="text" value={prompt.label} onChange={(event) => onChange({ ...prompt, label: event.target.value })} />
        </div>
        <div className="field">
          <label htmlFor={`${id}-kind`}>Used for</label>
          <select id={`${id}-kind`} value={prompt.kind} onChange={(event) => onChange({ ...prompt, kind: event.target.value as PromptKind })}>
            {Object.entries(KINDS).map(([kind, label]) => (
              <option key={kind} value={kind}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <button type="button" className="button" onClick={onRemove}>
          Remove
        </button>
      </div>
      <div className="field">
        <label htmlFor={`${id}-template`}>Prompt</label>
        <textarea
          ref={textarea}
          id={`${id}-template`}
          className="code"
          rows={4}
          value={prompt.template}
          aria-describedby={unknown.length > 0 ? `${id}-unknown` : undefined}
          onChange={(event) => onChange({ ...prompt, template: event.target.value })}
        />
        {unknown.length > 0 && (
          <p className="warning" id={`${id}-unknown`}>
            {unknown.map((name) => `{{${name}}}`).join(', ')} will stay as plain text here. This kind of prompt has no such value.
          </p>
        )}
        <div className="variables" role="group" aria-label="Insert a value">
          <span className="hint">Insert</span>
          {variables.map((name) => (
            <button key={name} type="button" className="chip" onMouseDown={(event) => event.preventDefault()} onClick={() => insert(name)}>
              {name}
            </button>
          ))}
        </div>
      </div>
    </article>
  )
}
