export interface ToastState {
  msg: string;
  show: boolean;
  id: number;
  tone?: 'foul' | 'good';
}

export default function Toast({ state }: { state: ToastState }) {
  return (
    <div key={state.id} className={`toast${state.show ? ' show' : ''}${state.tone ? ` ${state.tone}` : ''}`} role="status" aria-live="polite">
      {state.tone === 'foul' && <b className="toast-tag">Foul</b>}
      {state.tone === 'foul' ? state.msg.replace(/^Foul:\s*/, '') : state.msg}
    </div>
  );
}
