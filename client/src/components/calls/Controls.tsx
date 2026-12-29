import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { canShareScreen, listDevices, MediaError, onDevicesChanged } from 'chatly-sdk/calls';
import type { Devices, LocalMedia, ScreenShare } from 'chatly-sdk/calls';
import { useEvents } from '../../calls/useEvents';

interface ControlsProps {
  local: LocalMedia;
  screen?: ScreenShare;
  onLeave?: () => void;
  children?: ReactNode;
}

/** Microphone, camera, screen and devices. The same for calls with one person and with many. */
export function Controls({ local, screen, onLeave, children }: ControlsProps) {
  useEvents(local, 'change', 'lost');
  useEvents(screen, 'change');
  const [error, setError] = useState('');
  const [isChoosing, setIsChoosing] = useState(false);

  const run = (action: () => Promise<void>) => () => {
    setError('');
    action().catch((cause) => {
      if (!(cause instanceof MediaError && cause.reason === 'cancelled')) setError(cause.message);
    });
  };

  return (
    <div className="call-controls">
      {error && <div className="error-message">{error}</div>}
      {isChoosing && <DeviceSettings local={local} onError={setError} />}
      <div className="call-buttons">
        <Toggle isOn={local.isMicrophoneOn} on="🎤" off="🔇" label="microphone"
          onClick={run(() => (local.isMicrophoneOn ? local.mute() : local.turnOnMicrophone()))} />
        <Toggle isOn={local.isCameraOn} on="📹" off="🚫" label="camera"
          onClick={run(() => (local.isCameraOn ? local.turnOffCamera() : local.turnOnCamera()))} />
        {screen && canShareScreen() && (
          <Toggle isOn={screen.isOn} on="🖥️" off="🖥️" label="screen sharing"
            onClick={run(() => (screen.isOn ? screen.stop() : screen.start()))} />
        )}
        <button className="call-button" aria-pressed={isChoosing} title="Devices" onClick={() => setIsChoosing(!isChoosing)}>⚙️</button>
        {children}
        {onLeave && <button className="call-button leave" title="Leave the call" onClick={onLeave}>📞</button>}
      </div>
    </div>
  );
}

function Toggle({ isOn, on, off, label, onClick }: { isOn: boolean; on: string; off: string; label: string; onClick: () => void }) {
  const title = `Turn ${isOn ? 'off' : 'on'} ${label}`;
  return (
    <button className={`call-button ${isOn ? 'on' : ''}`} aria-pressed={isOn} title={title} aria-label={title} onClick={onClick}>
      {isOn ? on : off}
    </button>
  );
}

function DeviceSettings({ local, onError }: { local: LocalMedia; onError: (message: string) => void }) {
  const [devices, setDevices] = useState<Devices | null>(null);
  useEffect(() => {
    const update = () => void listDevices().then(setDevices, (cause) => onError(cause.message));
    update();
    return onDevicesChanged(update);
  }, [onError]);
  if (!devices) return null;

  const choose = (kind: 'Microphone' | 'Camera', list: MediaDeviceInfo[], use: (deviceId: string) => Promise<void>) => (
    <label>
      {kind}
      <select aria-label={kind} defaultValue="" onChange={({ target }) => use(target.value).catch((cause) => onError(cause.message))}>
        <option value="" disabled>Choose</option>
        {list.map(({ deviceId, label }, i) => (
          // Browsers tell the names only after the user allowed a device
          <option key={deviceId || i} value={deviceId}>{label || `${kind} ${i + 1}`}</option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="device-settings">
      {choose('Microphone', devices.microphones, (deviceId) => local.useMicrophone({ deviceId }))}
      {choose('Camera', devices.cameras, (deviceId) => local.useCamera({ deviceId }))}
    </div>
  );
}
