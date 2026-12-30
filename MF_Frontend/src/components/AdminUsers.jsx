import { useCallback, useEffect, useState } from 'react';

const EMPTY = { username: '', email: '', password: '', role: 'catalog_manager' };

// Visible only to super admins. The server enforces the same rule.
export default function AdminUsers({ token, apiBase }) {
  const [me, setMe] = useState(null);
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [show, setShow] = useState(false);
  const [message, setMessage] = useState('');

  const call = useCallback(async (path, method = 'GET', body) => {
    const res = await fetch(`${apiBase}/api/admin/${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const d = data.detail;
      throw new Error(Array.isArray(d) ? d.map((x) => x.msg).join('; ') : d || 'Request failed');
    }
    return data;
  }, [token, apiBase]);

  useEffect(() => {
    call('me')
      .then((u) => {
        setMe(u);
        return u.roles.includes('super_admin') ? call('users').then(setUsers) : null;
      })
      .catch((err) => setMessage(`Could not load admin users: ${err.message}`));
  }, [call]);

  if (!me) return message ? <p className="admin-users" role="alert">{message}</p> : null;
  if (!me.roles.includes('super_admin')) {
    return (
      <p className="admin-users">
        Signed in as {me.username}. Only a super admin can create users.
      </p>
    );
  }

  const run = async (action, done) => {
    setMessage('');
    try {
      await action();
      setUsers(await call('users'));
      setMessage(done);
    } catch (err) {
      setMessage(err.message);
    }
  };

  const field = (name, label, type) => (
    <input aria-label={label} placeholder={label} type={type} value={form[name]} required
      autoComplete="off" onChange={(e) => setForm({ ...form, [name]: e.target.value })} />
  );

  return (
    <details className="admin-users" open>
      <summary>Create user / manage admin users</summary>
      <form onSubmit={(e) => {
        e.preventDefault();
        run(async () => { await call('users', 'POST', form); setForm(EMPTY); }, 'User created.');
      }}>
        {field('username', 'Username', 'text')}
        {field('email', 'Email', 'email')}
        {field('password', 'Temporary password (10+)', show ? 'text' : 'password')}
        <select aria-label="Role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
          <option value="catalog_manager">Catalog manager</option>
          <option value="admin">Admin</option>
          <option value="super_admin">Super admin</option>
        </select>
        <button type="button" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'} password</button>
        <button type="submit">Create user</button>
      </form>
      {message && <p role="status">{message}</p>}
      <ul>
        {users.map((u) => (
          <li key={u.id}>
            <span>{u.username} ({u.roles.join(', ')}){u.is_active ? '' : ' - disabled'}</span>
            {u.id !== me.id && (
              <button type="button" onClick={() => run(
                () => call(`users/${u.id}`, 'PATCH', { is_active: !u.is_active }), 'User updated.')}>
                {u.is_active ? 'Disable' : 'Enable'}
              </button>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
