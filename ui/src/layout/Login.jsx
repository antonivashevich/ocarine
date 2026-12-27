import React, { useState, useCallback, useEffect } from 'react'
import { FaApple } from 'react-icons/fa'
import { FcGoogle } from 'react-icons/fc'
import { RiEyeLine, RiEyeOffLine } from 'react-icons/ri'
import './Login.css'
import PropTypes from 'prop-types'
import { Field, Form } from 'react-final-form'
import { useDispatch } from 'react-redux'
import { useHistory } from 'react-router-dom'
import Link from '@material-ui/core/Link'
import { ThemeProvider } from '@material-ui/core/styles'
import {
  createMuiTheme,
  useCheckAuth,
  useLogin,
  useNotify,
  useTranslate,
  useVersion,
} from 'react-admin'
import OcarineMark from '../common/OcarineMark'

import Notification from './Notification'
import useCurrentTheme from '../themes/useCurrentTheme'
import config from '../config'
import { baseUrl } from '../utils/urls'
import { clearQueue } from '../actions'
import { INSIGHTS_DOC_URL } from '../consts.js'

const renderInput = ({
  meta: { touched, error } = {},
  input: { ...inputProps },
  label,
  type = 'text',
  disabled,
  autoFocus,
  spellCheck,
}) => {
  const visibleError = touched && error
  return (
    <label>
      {label}
      <input
        {...inputProps}
        type={type}
        disabled={disabled}
        autoFocus={autoFocus}
        spellCheck={spellCheck}
        autoCapitalize="none"
        autoCorrect="off"
        aria-invalid={visibleError ? 'true' : undefined}
      />
      {visibleError && <small role="alert">{visibleError}</small>}
    </label>
  )
}

const AuthPanel = ({ title, children }) => (
  <div className="oc-auth-panel">
    <div className="oc-brand-row">
      <OcarineMark className="oc-mark" size={32} />
      <span className="oc-brand-name">Ocarine</span>
    </div>
    <h1>{title}</h1>
    {children}
  </div>
)

const EmailRegistration = ({ onCancel, onLogin, loading }) => {
  const translate = useTranslate()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [remaining, setRemaining] = useState(0)
  const disabled = busy || loading

  useEffect(() => {
    if (!remaining) return
    const timer = setTimeout(() => setRemaining(remaining - 1), 1000)
    return () => clearTimeout(timer)
  }, [remaining])

  const submit = async (verify, fields) => {
    const address = email.trim().toLowerCase()
    const body = { email: address }
    if (verify) {
      body.code = fields.get('code')
      body.password = fields.get('password')
      if (body.password !== fields.get('confirmPassword')) {
        setError('ra.validation.passwordDoesNotMatch')
        return
      }
    }
    setBusy(true)
    setError('')
    try {
      const response = await fetch(
        baseUrl('/auth/register/' + (verify ? 'verify' : 'code')),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
      )
      if (!response.ok) {
        const messages = {
          400: verify ? 'registration_password' : 'registration_address',
          401: 'registration_invalid',
          409: 'registration_exists',
          429: 'registration_limit',
        }
        setError(
          'ra.auth.' + (messages[response.status] || 'registration_failed'),
        )
      } else if (verify) {
        onCancel()
        onLogin({ username: address, password: body.password })
      } else {
        setEmail(address)
        setSent(true)
        setRemaining(60)
      }
    } catch {
      setError('errors.network_error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthPanel key={sent} title={translate('ra.auth.registration_start')}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          submit(sent, new FormData(event.currentTarget))
        }}
      >
        <div role="status">
          {translate(
            sent ? 'ra.auth.registration_sent' : 'ra.auth.registration_intro',
          )}
        </div>
        <label>
          {translate('ra.auth.registration_email')}
          <input
            required
            type="email"
            autoComplete="email"
            name="email"
            value={email}
            disabled={disabled || sent}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        {sent && (
          <>
            <label>
              {translate('ra.auth.registration_code')}
              <input
                required
                autoFocus
                name="code"
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
              />
            </label>
            <label>
              {translate('ra.auth.password')}
              <input
                required
                type="password"
                autoComplete="new-password"
                name="password"
                minLength={12}
                aria-describedby="password-hint"
              />
            </label>
            <small id="password-hint">
              {translate('ra.auth.registration_password')}
            </small>
            <label>
              {translate('ra.auth.confirmPassword')}
              <input
                required
                type="password"
                autoComplete="new-password"
                name="confirmPassword"
              />
            </label>
          </>
        )}
        {error && <div role="alert">{translate(error)}</div>}
        <button type="submit" disabled={disabled}>
          {translate(
            sent
              ? 'ra.auth.registration_activate'
              : 'ra.auth.registration_send',
          )}
        </button>
        {sent && (
          <button
            type="button"
            disabled={disabled || remaining > 0}
            onClick={() => submit(false)}
          >
            {translate('ra.auth.registration_resend')}
            {remaining > 0 && ` (${remaining})`}
          </button>
        )}
        <button type="button" disabled={disabled} onClick={onCancel}>
          {translate('ra.auth.registration_back')}
        </button>
      </form>
    </AuthPanel>
  )
}

const FormLogin = ({ loading, handleSubmit, authError, onClearError }) => {
  const [step, setStep] = useState('account')
  const [username, setUsername] = useState('')
  const [error, setError] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const translate = useTranslate()
  const passwordStep = step === 'password'

  const changeStep = (next) => {
    setError(false)
    setShowPassword(false)
    onClearError?.()
    setStep(next)
  }

  const submit = (event) => {
    event.preventDefault()
    if (loading) return
    const fields = new FormData(event.currentTarget)
    if (!passwordStep) {
      const account = fields.get('username').trim()
      if (!account) return setError(true)
      setUsername(account)
      changeStep('password')
      return
    }
    const password = fields.get('password')
    if (!password) return setError(true)
    handleSubmit({ username, password })
  }

  if (step === 'register') {
    return (
      <EmailRegistration
        onCancel={() => changeStep('account')}
        onLogin={handleSubmit}
        loading={loading}
      />
    )
  }

  return (
    <AuthPanel
      key={step}
      title={translate(
        passwordStep ? 'ra.auth.sign_in' : 'ra.auth.welcome_back',
      )}
    >
      {!passwordStep && config.welcomeMessage && (
        <div dangerouslySetInnerHTML={{ __html: config.welcomeMessage }} />
      )}
      <form onSubmit={submit} noValidate>
        {passwordStep ? (
          <>
            <button
              type="button"
              disabled={loading}
              onClick={() => changeStep('account')}
            >
              {username} · {translate('ra.auth.change_account')}
            </button>
            <input
              type="hidden"
              name="username"
              autoComplete="username"
              value={username}
            />
            <label>
              {translate('ra.auth.password')}
              <span className="oc-password-field">
                <input
                  autoFocus
                  required
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  disabled={loading}
                  aria-invalid={error || !!authError}
                  aria-describedby={authError ? 'oc-login-error' : undefined}
                  onChange={() => {
                    setError(false)
                    onClearError?.()
                  }}
                />
                <button
                  type="button"
                  className="oc-password-toggle"
                  aria-label={translate(
                    showPassword
                      ? 'ocarine.hidePassword'
                      : 'ocarine.showPassword',
                  )}
                  aria-pressed={showPassword}
                  disabled={loading}
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? (
                    <RiEyeOffLine size={19} aria-hidden="true" />
                  ) : (
                    <RiEyeLine size={19} aria-hidden="true" />
                  )}
                </button>
              </span>
            </label>
          </>
        ) : (
          <label>
            {translate(
              config.emailRegistration
                ? 'ra.auth.username_or_email'
                : 'ra.auth.username',
            )}
            <input
              required
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={username}
              disabled={loading}
              aria-invalid={error}
              onChange={(event) => {
                setUsername(event.target.value)
                setError(false)
              }}
            />
          </label>
        )}
        {error && <div role="alert">{translate('ra.validation.required')}</div>}
        {!error && authError && (
          <div id="oc-login-error" role="alert">
            {translate(authError)}
          </div>
        )}
        <button type="submit" disabled={loading}>
          {loading ? (
            <span
              className="oc-signing-in"
              role="status"
              aria-label={translate('ra.auth.sign_in')}
            >
              <span />
              <span />
              <span />
              <span />
              <span />
            </span>
          ) : (
            translate(passwordStep ? 'ra.auth.sign_in' : 'ra.auth.continue')
          )}
        </button>
      </form>
      {!passwordStep && (
        <>
          {config.socialError && (
            <div role="alert">
              {config.socialSubject
                ? translate('ra.auth.social_unlinked', {
                    subject: config.socialSubject,
                  })
                : translate('ra.auth.sign_in_error')}
            </div>
          )}
          {!!config.socialProviders?.length && (
            <div className="oc-providers">
              <span>{translate('ra.auth.or')}</span>
              {config.socialProviders.map((provider) => {
                const Icon = provider === 'google' ? FcGoogle : FaApple
                return (
                  <a key={provider} href={baseUrl(`/auth/${provider}/start`)}>
                    <Icon aria-hidden="true" size={22} />
                    {translate(`ra.auth.sign_in_${provider}`)}
                  </a>
                )
              })}
            </div>
          )}
          {config.emailRegistration && (
            <div className="oc-register">
              {translate('ra.auth.no_account')}
              <button
                type="button"
                disabled={loading}
                onClick={() => changeStep('register')}
              >
                {translate('ra.auth.registration_start')}
              </button>
            </div>
          )}
        </>
      )}
      <Notification />
    </AuthPanel>
  )
}

const InsightsNotice = ({ url }) => {
  const translate = useTranslate()

  const anchorRegex = /\[(.+?)]/g
  const originalMsg = translate('ra.auth.insightsCollectionNote')

  // Split the entire message on newlines
  const lines = originalMsg.split('\n')

  const renderedLines = lines.map((line, lineIndex) => {
    const segments = []
    let lastIndex = 0
    let match

    // Find bracketed text in each line
    while ((match = anchorRegex.exec(line)) !== null) {
      // match.index is where "[something]" starts
      // match[1] is the text inside the brackets
      const bracketText = match[1]

      // Push the text before the bracket
      segments.push(line.slice(lastIndex, match.index))

      // Push the <Link> component
      segments.push(
        <Link
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          key={`${lineIndex}-${match.index}`}
          className="oc-auth-link"
        >
          {bracketText}
        </Link>,
      )

      // Update lastIndex to the character right after the bracketed text
      lastIndex = match.index + match[0].length
    }

    // Push the remaining text after the last bracket
    segments.push(line.slice(lastIndex))

    // Return this line’s parts, plus a <br/> if not the last line
    return (
      <React.Fragment key={lineIndex}>
        {segments}
        {lineIndex < lines.length - 1 && <br />}
      </React.Fragment>
    )
  })

  return <div className="oc-auth-notice">{renderedLines}</div>
}

const FormSignUp = ({ loading, handleSubmit, validate }) => {
  const translate = useTranslate()

  return (
    <main className="oc-auth">
      <AuthPanel title={translate('ra.auth.welcome1')}>
        <p className="oc-auth-subtitle">{translate('ra.auth.welcome2')}</p>
        <Form
          onSubmit={handleSubmit}
          validate={validate}
          render={({ handleSubmit }) => (
            <form onSubmit={handleSubmit} noValidate>
              <Field
                autoFocus
                name="username"
                component={renderInput}
                label={translate('ra.auth.username')}
                disabled={loading}
                spellCheck={false}
              />
              <Field
                name="password"
                component={renderInput}
                label={translate('ra.auth.password')}
                type="password"
                disabled={loading}
              />
              <Field
                name="confirmPassword"
                component={renderInput}
                label={translate('ra.auth.confirmPassword')}
                type="password"
                disabled={loading}
              />
              <button type="submit" disabled={loading}>
                {loading ? (
                  <span
                    className="oc-signing-in"
                    role="status"
                    aria-label={translate('ra.auth.buttonCreateAdmin')}
                  >
                    <span />
                    <span />
                    <span />
                    <span />
                    <span />
                  </span>
                ) : (
                  translate('ra.auth.buttonCreateAdmin')
                )}
              </button>
              <InsightsNotice url={INSIGHTS_DOC_URL} />
            </form>
          )}
        />
        <Notification />
      </AuthPanel>
    </main>
  )
}

const Login = ({ location }) => {
  const [loading, setLoading] = useState(false)
  const [authError, setAuthError] = useState('')
  const translate = useTranslate()
  const notify = useNotify()
  const login = useLogin()
  const dispatch = useDispatch()
  const checkAuth = useCheckAuth()
  const history = useHistory()

  // Signed-in users opening #/login go straight to the app;
  // replace keeps Back from bouncing.
  useEffect(() => {
    checkAuth({}, false)
      .then(() => history.replace('/'))
      .catch(() => {})
  }, [checkAuth, history])

  const handleSubmit = useCallback(
    (auth) => {
      setLoading(true)
      setAuthError('')
      dispatch(clearQueue())
      login(auth, location.state ? location.state.nextPathname : '/').catch(
        (error) => {
          const message =
            typeof error === 'string'
              ? error
              : typeof error === 'undefined' || !error.message
                ? 'ra.auth.sign_in_error'
                : error.message
          setLoading(false)
          setAuthError(message)
          notify(message, 'warning')
        },
      )
    },
    [dispatch, login, notify, setLoading, location],
  )

  const validateLogin = useCallback(
    (values) => {
      const errors = {}
      if (!values.username) {
        errors.username = translate('ra.validation.required')
      }
      if (!values.password) {
        errors.password = translate('ra.validation.required')
      }
      return errors
    },
    [translate],
  )

  const validateSignup = useCallback(
    (values) => {
      const errors = validateLogin(values)
      const regex = /^\w+$/g
      if (values.username && !values.username.match(regex)) {
        errors.username = translate('ra.validation.invalidChars')
      }
      if (!values.confirmPassword) {
        errors.confirmPassword = translate('ra.validation.required')
      }
      if (values.confirmPassword !== values.password) {
        errors.confirmPassword = translate('ra.validation.passwordDoesNotMatch')
      }
      return errors
    },
    [translate, validateLogin],
  )

  if (config.firstTime) {
    return (
      <FormSignUp
        handleSubmit={handleSubmit}
        validate={validateSignup}
        loading={loading}
      />
    )
  }
  return (
    <main className="oc-auth">
      <FormLogin
        handleSubmit={handleSubmit}
        loading={loading}
        authError={authError}
        onClearError={() => setAuthError('')}
      />
    </main>
  )
}

Login.propTypes = {
  authProvider: PropTypes.func,
  previousRoute: PropTypes.string,
}

// We need to put the ThemeProvider decoration in another component
// Because otherwise the useStyles() hook used in Login won't get
// the right theme
const LoginWithTheme = (props) => {
  const theme = useCurrentTheme()
  const version = useVersion()

  return (
    <ThemeProvider theme={createMuiTheme(theme)}>
      <Login key={version} {...props} />
    </ThemeProvider>
  )
}

export default LoginWithTheme
