import React, { useState, useCallback, useEffect } from 'react'
import { FaApple } from 'react-icons/fa'
import { FcGoogle } from 'react-icons/fc'
import { RiSoundModuleFill } from 'react-icons/ri'
import './Login.css'
import PropTypes from 'prop-types'
import { Field, Form } from 'react-final-form'
import { useDispatch } from 'react-redux'
import { useHistory } from 'react-router-dom'
import Button from '@material-ui/core/Button'
import Card from '@material-ui/core/Card'
import CardActions from '@material-ui/core/CardActions'
import CircularProgress from '@material-ui/core/CircularProgress'
import Link from '@material-ui/core/Link'
import TextField from '@material-ui/core/TextField'
import { ThemeProvider, makeStyles } from '@material-ui/core/styles'
import {
  createMuiTheme,
  useCheckAuth,
  useLogin,
  useNotify,
  useTranslate,
  useVersion,
} from 'react-admin'
import Logo from '../icons/android-icon-192x192.png'

import Notification from './Notification'
import useCurrentTheme from '../themes/useCurrentTheme'
import config from '../config'
import { baseUrl } from '../utils/urls'
import { clearQueue } from '../actions'
import { INSIGHTS_DOC_URL } from '../consts.js'

const useStyles = makeStyles(
  (theme) => ({
    main: {
      display: 'flex',
      flexDirection: 'column',
      minHeight: '100vh',
      alignItems: 'center',
      justifyContent: 'flex-start',
      background: `url(${config.loginBackgroundURL})`,
      backgroundRepeat: 'no-repeat',
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    },
    card: {
      minWidth: 300,
      marginTop: '6em',
      overflow: 'visible',
    },
    avatar: {
      margin: '1em',
      display: 'flex',
      justifyContent: 'center',
      marginTop: '-3em',
    },
    icon: {
      backgroundColor: 'transparent',
      width: '6.3em',
      height: '6.3em',
    },
    systemName: {
      marginTop: '1em',
      display: 'flex',
      justifyContent: 'center',
      color: '#3f51b5', //theme.palette.grey[500]
    },
    welcome: {
      marginTop: '1em',
      padding: '0 1em 1em 1em',
      display: 'flex',
      justifyContent: 'center',
      flexWrap: 'wrap',
      color: '#3f51b5', //theme.palette.grey[500]
    },
    form: {
      padding: '0 1em 1em 1em',
    },
    input: {
      marginTop: '1em',
    },
    actions: {
      padding: '0 1em 1em 1em',
    },
    button: {},
    systemNameLink: {
      textDecoration: 'none',
    },
    message: {
      marginTop: '1em',
      padding: '0 1em 1em 1em',
      textAlign: 'center',
      wordBreak: 'break-word',
      fontSize: '0.875em',
    },
  }),
  { name: 'NDLogin' },
)

const renderInput = ({
  meta: { touched, error } = {},
  input: { ...inputProps },
  ...props
}) => {
  const visibleError = touched && error
  return (
    <TextField
      error={!!visibleError}
      inputProps={{
        // mobile keyboards: suppress capitalization and correction for login related fields
        autoCapitalize: 'none',
        autoCorrect: 'off',
        ...inputProps,
      }}
      helperText={visibleError}
      {...props}
      fullWidth
    />
  )
}

const AuthPanel = ({ title, children }) => (
  <div className="oc-auth-panel">
    <RiSoundModuleFill className="oc-mark" role="img" aria-label="Ocarine" />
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

const FormLogin = ({ loading, handleSubmit }) => {
  const [step, setStep] = useState('account')
  const [username, setUsername] = useState('')
  const [error, setError] = useState(false)
  const translate = useTranslate()
  const passwordStep = step === 'password'

  const changeStep = (next) => {
    setError(false)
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
              <input
                autoFocus
                required
                name="password"
                type="password"
                autoComplete="current-password"
                disabled={loading}
                aria-invalid={error}
                onChange={() => setError(false)}
              />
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
  const classes = useStyles()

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
          style={{ cursor: 'pointer' }}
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

  return <div className={classes.message}>{renderedLines}</div>
}

const FormSignUp = ({ loading, handleSubmit, validate }) => {
  const translate = useTranslate()
  const classes = useStyles()

  return (
    <Form
      onSubmit={handleSubmit}
      validate={validate}
      render={({ handleSubmit }) => (
        <form onSubmit={handleSubmit} noValidate>
          <div className={classes.main}>
            <Card className={classes.card}>
              <div className={classes.avatar}>
                <img src={Logo} className={classes.icon} alt={'logo'} />
              </div>
              <div className={classes.welcome}>
                {translate('ra.auth.welcome1')}
              </div>
              <div className={classes.welcome}>
                {translate('ra.auth.welcome2')}
              </div>
              <div className={classes.form}>
                <div className={classes.input}>
                  <Field
                    autoFocus
                    name="username"
                    component={renderInput}
                    label={translate('ra.auth.username')}
                    disabled={loading}
                    spellCheck={false}
                  />
                </div>
                <div className={classes.input}>
                  <Field
                    name="password"
                    component={renderInput}
                    label={translate('ra.auth.password')}
                    type="password"
                    disabled={loading}
                  />
                </div>
                <div className={classes.input}>
                  <Field
                    name="confirmPassword"
                    component={renderInput}
                    label={translate('ra.auth.confirmPassword')}
                    type="password"
                    disabled={loading}
                  />
                </div>
              </div>
              <CardActions className={classes.actions}>
                <Button
                  variant="contained"
                  type="submit"
                  color="primary"
                  disabled={loading}
                  className={classes.button}
                  fullWidth
                >
                  {loading && <CircularProgress size={25} thickness={2} />}
                  {translate('ra.auth.buttonCreateAdmin')}
                </Button>
              </CardActions>
              <InsightsNotice url={INSIGHTS_DOC_URL} />
            </Card>
            <Notification />
          </div>
        </form>
      )}
    />
  )
}

const Login = ({ location }) => {
  const [loading, setLoading] = useState(false)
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
      dispatch(clearQueue())
      login(auth, location.state ? location.state.nextPathname : '/').catch(
        (error) => {
          setLoading(false)
          notify(
            typeof error === 'string'
              ? error
              : typeof error === 'undefined' || !error.message
                ? 'ra.auth.sign_in_error'
                : error.message,
            'warning',
          )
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
      <FormLogin handleSubmit={handleSubmit} loading={loading} />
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
