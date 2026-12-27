import { useSelector, useDispatch } from 'react-redux'
import { useTranslate } from 'react-admin'
import { Link } from 'react-router-dom'
import { RiPlayFill, RiPlayListAddLine } from 'react-icons/ri'
import { play } from './music'
import { addTracks } from '../actions'
import { CollectionButton } from '../common/CollectionButton'
import { PlayButton } from '../common/PlayButton'
import subsonic from '../subsonic'
const art = (s) => subsonic.getCoverArtUrl(s, 300)

export default function Shelf({ title, items, type, to, onCollectionChange }) {
  const current = useSelector((s) => s.player.current)
  const t = useTranslate()
  const dispatch = useDispatch()
  if (!items.length) return null
  return (
    <section>
      <h2>
        {t('ocarine.' + title)}
        {to && <Link to={to}>{t('ocarine.more')}</Link>}
      </h2>
      <div className={'oc-row ' + type}>
        {items.map((s) =>
          type === 'song' ? (
            <div
              key={s.id}
              className="oc-pick"
              data-current={current?.trackId === s.id}
              data-playing={current?.trackId === s.id && !current.paused}
            >
              <button onClick={() => dispatch(play(items, s.id))}>
                <span className="oc-thumb">
                  <img alt="" src={art(s)} />
                  <RiPlayFill aria-hidden="true" />
                  <i aria-hidden="true" />
                </span>
                <span>
                  <b>{s.title}</b>
                  <small>{s.artist}</small>
                </span>
              </button>
              <CollectionButton record={s} onChange={onCollectionChange} />
              <button
                aria-label={t('ocarine.add')}
                title={t('ocarine.add')}
                onClick={() => dispatch(addTracks({ [s.id]: s }))}
              >
                <RiPlayListAddLine />
              </button>
            </div>
          ) : (
            <div className="oc-card" key={s.id}>
              <Link to={'/' + type + '/' + s.id + '/show'}>
                <img loading="lazy" alt="" src={art(s)} />
                <b title={s.name}>{s.name}</b>
                <small>
                  {type === 'artist'
                    ? s.songCount != null &&
                      t('ocarine.trackCount', { smart_count: s.songCount })
                    : type === 'playlist'
                      ? [
                          s.ownerName,
                          s.songCount != null &&
                            t('ocarine.trackCount', {
                              smart_count: s.songCount,
                            }),
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      : [s.year, s.albumArtist || s.artist]
                          .filter(Boolean)
                          .join(' · ')}
                </small>
              </Link>
              {type !== 'playlist' && (
                <PlayButton
                  record={s}
                  artist={type === 'artist'}
                  className="oc-album-play"
                />
              )}
            </div>
          ),
        )}
      </div>
    </section>
  )
}
