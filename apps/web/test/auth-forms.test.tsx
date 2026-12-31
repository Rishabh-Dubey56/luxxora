import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LoginForm } from '@/components/auth/login-form';
import { RegisterForm } from '@/components/auth/register-form';
import { enter } from '@/lib/session';
import { me, on, refuse, sent, show } from './support';

const signIn = async (user: ReturnType<typeof show>['user'], email = 'riya@example.com', password = 'Luxora-2026-ok') => {
  if (email) await user.type(screen.getByLabelText('Email'), email);
  if (password) await user.type(screen.getByLabelText('Password'), password);
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
};

describe('sign-in form', () => {
  it('asks for both fields before it calls the server', async () => {
    const { user } = show(<LoginForm />);
    await signIn(user, '', '');
    expect(screen.getByLabelText('Email')).toBeInvalid();
    expect(screen.getByLabelText('Password')).toBeInvalid();
    expect(screen.getByLabelText('Email')).toHaveFocus();
    expect(sent('POST /auth/login')).toHaveLength(0);
  });

  it('shows the answer for a wrong password and lets the person try again', async () => {
    on('POST /auth/login', () => refuse(401, 'BAD_CREDENTIALS', 'That email and password do not match'));
    const { user } = show(<LoginForm />);
    await signIn(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('That email and password do not match');
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
    expect(enter).not.toHaveBeenCalled();
  });

  it('goes on to the page that was asked for, but never to another site', async () => {
    on('POST /auth/login', () => ({ status: 'signed_in', user: me() }));
    const first = show(<LoginForm next="/checkout" />);
    await signIn(first.user);
    await waitFor(() => expect(enter).toHaveBeenLastCalledWith('/checkout'));
    first.unmount();
    const second = show(<LoginForm next="//evil.example/phish" />);
    await signIn(second.user);
    await waitFor(() => expect(enter).toHaveBeenLastCalledWith('/account'));
    expect(sent('POST /auth/login')[0]).toMatchObject({ csrf: 'signed-token', body: { email: 'riya@example.com' } });
  });

  it('offers a new link when the address is not verified yet', async () => {
    on('POST /auth/login', () => refuse(403, 'EMAIL_NOT_VERIFIED', 'Verify your email address first.'));
    on('POST /auth/resend-verification', () => ({ ok: true }));
    const { user } = show(<LoginForm />);
    await signIn(user);
    await user.click(await screen.findByRole('button', { name: /send|resend|new link/i }));
    await waitFor(() => expect(sent('POST /auth/resend-verification')[0]?.body).toEqual({ email: 'riya@example.com' }));
  });

  it('asks for the second step, keeps it open after a wrong code, and starts over when it expires', async () => {
    let answer: unknown = refuse(401, 'BAD_CODE', 'That code is not right', { code: 'That code is not right' });
    on('POST /auth/login', () => ({ status: 'mfa_required', challenge: 'a-challenge-that-is-long-enough' }));
    on('POST /auth/login/mfa', () => answer);
    const { user } = show(<LoginForm />);
    await signIn(user);
    const code = await screen.findByLabelText('Authentication code');
    await user.type(code, '123456');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('That code is not right')).toBeInTheDocument();
    await waitFor(() => expect(code).toHaveFocus());
    answer = refuse(401, 'CHALLENGE_EXPIRED', 'Sign in again to get a new code prompt');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByLabelText('Password')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Sign in again');
  });
});

describe('registration form', () => {
  const fill = async (user: ReturnType<typeof show>['user'], over: Partial<Record<'name' | 'email' | 'password' | 'confirm', string>> = {}) => {
    const v = { name: 'Riya Sen', email: 'riya@example.com', password: 'Luxora-2026-ok', confirm: 'Luxora-2026-ok', ...over };
    await user.type(screen.getByLabelText('Full name'), v.name);
    await user.type(screen.getByLabelText('Email'), v.email);
    await user.type(screen.getByLabelText('Password'), v.password);
    await user.type(screen.getByLabelText('Confirm password'), v.confirm);
  };
  const create = () => screen.getByRole('button', { name: 'Create account' });

  it('checks the password, its copy and the terms', async () => {
    const { user } = show(<RegisterForm google={null} />);
    await fill(user, { password: 'short', confirm: 'different' });
    await user.click(create());
    expect(screen.getByLabelText('Password')).toBeInvalid();
    expect(screen.getByLabelText('Confirm password')).toBeInvalid();
    expect(screen.getByRole('checkbox', { name: /I accept/ })).toBeInvalid();
    expect(screen.getByLabelText('Full name')).toBeValid();
    expect(sent('POST /auth/register')).toHaveLength(0);
  });

  it('sends the details once they are right and says to check the inbox', async () => {
    on('POST /auth/register', () => ({ ok: true }));
    const { user } = show(<RegisterForm google={null} />);
    await fill(user);
    await user.click(screen.getByRole('checkbox', { name: /I accept/ }));
    await user.click(create());
    expect(await screen.findByRole('heading', { name: 'Check your inbox' })).toBeInTheDocument();
    expect(sent('POST /auth/register')[0]?.body).toMatchObject({ name: 'Riya Sen', email: 'riya@example.com', acceptTerms: true, marketing: false });
  });

  it('puts what the server says next to the right field', async () => {
    on('POST /auth/register', () => refuse(400, 'VALIDATION', 'Check the highlighted fields', { password: 'This password is in lists of stolen passwords' }));
    const { user } = show(<RegisterForm google={null} />);
    await fill(user);
    await user.click(screen.getByRole('checkbox', { name: /I accept/ }));
    await user.click(create());
    expect(await screen.findByText('This password is in lists of stolen passwords')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toHaveFocus();
  });
});
