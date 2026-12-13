import React, { useState, useEffect } from 'react';
import { X, Layers, RotateCw, LoaderCircle } from 'lucide-react';
import { MinecraftVersionMeta, ModLoaderType, LoaderVersion, loaderNames } from '../../shared/types';

interface CreateInstanceModalProps {
  onClose: () => void;
  onCreated: (id: string) => void;
}

const field = 'w-full bg-nova-950 border border-nova-border rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400/60 disabled:text-neutral-500';

export const CreateInstanceModal: React.FC<CreateInstanceModalProps> = ({ onClose, onCreated }) => {
  const [name, setName] = useState('');
  const [versions, setVersions] = useState<MinecraftVersionMeta[]>([]);
  const [selectedVersion, setSelectedVersion] = useState('');
  const [loaderType, setLoaderType] = useState<ModLoaderType>('fabric');
  const [showSnapshots, setShowSnapshots] = useState(false);
  const [maxMemory, setMaxMemory] = useState(4096);
  const [loading, setLoading] = useState(false);
  const [loaderVersion, setLoaderVersion] = useState('');
  const [loaders, setLoaders] = useState<LoaderVersion[]>([]);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    if (selectedVersion) return;
    setError('');
    window.api.meta.getMinecraftVersions().then(list => {
      if (cancelled) return;
      const latest = list.find(v => v.type === 'release');
      if (!latest) throw new Error();
      setVersions(list);
      setSelectedVersion(latest.id);
    }).catch(() => {
      if (!cancelled) setError('Не удалось получить версии Minecraft. Проверьте подключение.');
    });
    return () => { cancelled = true; };
  }, [selectedVersion, retry]);

  useEffect(() => {
    if (!selectedVersion) return;
    let cancelled = false;
    setLoaders([]);
    setLoaderVersion('');
    setError('');
    setFetching(loaderType !== 'vanilla');
    if (loaderType === 'vanilla') return;
    window.api.meta.getLoaderVersions(loaderType, selectedVersion).then(list => {
      if (cancelled) return;
      setLoaders(list);
      setLoaderVersion(list[0]?.version || '');
      if (!list.length) setError(`Для Minecraft ${selectedVersion} нет сборки ${loaderNames[loaderType]}. Выберите другую версию игры или загрузчик.`);
    }).catch(() => {
      if (!cancelled) setError(`Не удалось получить версии ${loaderNames[loaderType]}. Проверьте подключение.`);
    }).finally(() => {
      if (!cancelled) setFetching(false);
    });
    return () => { cancelled = true; };
  }, [loaderType, selectedVersion, retry]);

  const defaultName = `Minecraft ${selectedVersion} · ${loaderNames[loaderType]}`;
  const ready = selectedVersion && (loaderType === 'vanilla' || loaderVersion) && !fetching && !loading;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setLoading(true);
    try {
      const created = await window.api.instances.create({
        name: name.trim() || defaultName,
        minecraftVersion: selectedVersion,
        loaderType,
        loaderVersion: loaderType === 'vanilla' ? undefined : loaderVersion,
        maxMemory,
      });
      onCreated(created.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось создать инстанс.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div role="dialog" aria-label="Новый инстанс" className="bg-nova-900 border border-nova-border w-full max-w-lg max-h-full rounded-2xl shadow-2xl flex flex-col">
        <div className="px-5 py-4 border-b border-nova-border flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-semibold text-white text-sm"><Layers size={16} /> Новый инстанс</h2>
          <button onClick={onClose} aria-label="Закрыть" className="text-neutral-500 hover:text-white"><X size={16} /></button>
        </div>
        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-4">
          <label className="block text-xs text-neutral-400">
            Название инстанса
            <input value={name} onChange={e => setName(e.target.value)} className={field + ' mt-1'}
              placeholder={selectedVersion ? defaultName : 'Название сборки'} />
          </label>
          <fieldset>
            <legend className="text-xs text-neutral-400 mb-2">Загрузчик модов</legend>
            <div className="grid grid-cols-5 gap-1.5">
              {(Object.keys(loaderNames) as ModLoaderType[]).map(type => (
                <button key={type} type="button" aria-pressed={type === loaderType}
                  onClick={() => setLoaderType(type)}
                  className={`rounded-lg border py-2 text-xs font-medium transition ${type === loaderType
                    ? 'border-cyan-400/50 text-cyan-300 bg-cyan-400/10'
                    : 'border-nova-border text-neutral-400 hover:text-white hover:border-neutral-600'}`}>
                  {loaderNames[type]}
                </button>
              ))}
            </div>
          </fieldset>
          <div>
            <div className="grid grid-cols-2 gap-4 text-xs text-neutral-400">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="mc-version">Версия Minecraft</label>
                  <label className="flex items-center gap-1 text-[10px] cursor-pointer">
                    <input type="checkbox" checked={showSnapshots} className="accent-cyan-400"
                      onChange={e => {
                        setShowSnapshots(e.target.checked);
                        if (!e.target.checked && versions.find(v => v.id === selectedVersion)?.type !== 'release') {
                          setSelectedVersion(versions.find(v => v.type === 'release')?.id || '');
                        }
                      }} />
                    Снапшоты
                  </label>
                </div>
                <select id="mc-version" className={field + ' font-mono'} value={selectedVersion}
                  onChange={e => setSelectedVersion(e.target.value)}>
                  {!selectedVersion && <option value="">{error ? 'Нет данных' : 'Загрузка…'}</option>}
                  {versions.filter(v => showSnapshots || v.type === 'release').map(v => (
                    <option key={v.id} value={v.id}>{v.id} {v.type !== 'release' ? `(${v.type})` : ''}</option>
                  ))}
                </select>
              </div>
              <label>
                Версия загрузчика
                <select value={loaderVersion} disabled={!loaders.length} onChange={e => setLoaderVersion(e.target.value)}
                  className={field + ' mt-1 font-mono'}>
                  {!loaders.length && <option value="">{loaderType === 'vanilla' ? 'Не требуется' : fetching ? 'Загрузка…' : '—'}</option>}
                  {loaders.map(({ version, stable }, index) => (
                    <option value={version} key={version}>
                      {version}{index === 0 && stable ? ' · рекомендуется' : loaderType === 'forge' && !stable ? ' · последняя' : ''}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {error ? (
              <div role="alert" className="mt-2 text-xs text-amber-300 flex items-center justify-between gap-3">
                <span>{error}</span>
                {!ready && <button type="button" onClick={() => setRetry(n => n + 1)} title="Повторить запрос"><RotateCw size={14} /></button>}
              </div>
            ) : (
              <p className="flex items-center gap-1.5 mt-2 text-[11px] text-neutral-400">
                {fetching && <LoaderCircle size={12} className="animate-spin" />}
                {loaderType === 'vanilla' ? 'Чистая игра без модов. Доступны ресурс-паки.' :
                  fetching ? 'Ищем совместимые версии…' : 'Загрузчик установится при первом запуске.'}
              </p>
            )}
          </div>

          <div>
            <div className="flex justify-between items-center text-xs mb-1.5">
              <span className="text-neutral-400">Выделение оперативной памяти</span>
              <span className="text-white font-mono">{maxMemory} МБ ({(maxMemory / 1024).toFixed(1)} ГБ)</span>
            </div>
            <input
              type="range"
              min="1024"
              max="16384"
              step="512"
              value={maxMemory}
              onChange={(e) => setMaxMemory(parseInt(e.target.value, 10))}
              className="w-full accent-white"
            />
            <div className="flex justify-between text-[10px] text-neutral-500 font-mono mt-1">
              <span>1 ГБ</span>
              <span>4 ГБ</span>
              <span>8 ГБ</span>
              <span>16 ГБ</span>
            </div>
          </div>

          {/* Action buttons */}
          <div className="pt-3 flex justify-end gap-2 border-t border-nova-border">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-full border border-white/10 hover:border-white/30 text-xs text-neutral-400 hover:text-white transition"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={!ready}
              className="px-5 py-1.5 rounded-full bg-white hover:bg-neutral-200 text-xs text-black font-medium transition duration-150 disabled:opacity-40"
            >
              {loading ? 'Создание...' : 'Создать инстанс'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
