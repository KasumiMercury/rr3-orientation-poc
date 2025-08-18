import { useState, useEffect, useRef } from "react";

// TypeScript definitions for AbsoluteOrientationSensor
declare global {
  interface Window {
    AbsoluteOrientationSensor?: new (options?: {
      frequency?: number;
      referenceFrame?: 'device' | 'screen';
    }) => AbsoluteOrientationSensor;
  }
}

interface AbsoluteOrientationSensor extends EventTarget {
  readonly quaternion: [number, number, number, number] | null;
  readonly timestamp: number | null;
  start(): void;
  stop(): void;
  addEventListener(type: 'reading', listener: () => void): void;
  addEventListener(type: 'error', listener: (event: Event) => void): void;
  removeEventListener(type: 'reading', listener: () => void): void;
  removeEventListener(type: 'error', listener: (event: Event) => void): void;
}

type SensorType = 'absolute-orientation' | 'device-orientation' | 'unsupported';
type CustomPermissionName = 'accelerometer' | 'gyroscope' | 'magnetometer';

const compassHeading = (alpha: number | null, beta: number | null, gamma: number | null): number | null => {
  if (alpha === null || beta === null || gamma === null) return null;
  
  const degtorad = Math.PI / 180;
  
  const _x = beta * degtorad;
  const _y = gamma * degtorad;
  const _z = alpha * degtorad;
  
  const cX = Math.cos(_x);
  const cY = Math.cos(_y);
  const cZ = Math.cos(_z);
  const sX = Math.sin(_x);
  const sY = Math.sin(_y);
  const sZ = Math.sin(_z);
  
  const Vx = -cZ * sY - sZ * sX * cY;
  const Vy = -sZ * sY + cZ * sX * cY;
  
  let heading = Math.atan2(Vx, Vy);
  
  heading = heading * (180 / Math.PI);
  
  if (heading < 0) {
    heading += 360;
  }
  
  return Math.round(heading);
};

const detectOS = (): 'iphone' | 'android' | 'pc' => {
  const userAgent = navigator.userAgent;
  if (userAgent.indexOf('iPhone') > -1 || userAgent.indexOf('iPad') > -1 || userAgent.indexOf('iPod') > -1) {
    return 'iphone';
  } else if (userAgent.indexOf('Android') > -1) {
    return 'android';
  } else {
    return 'pc';
  }
};

const calculateCompassHeading = (alpha: number | null, beta: number | null, gamma: number | null, webkitCompassHeading?: number): number | null => {
  const os = detectOS();
  
  if (os === 'iphone' && webkitCompassHeading !== undefined) {
    return Math.round(webkitCompassHeading);
  } else if (os === 'android' || os === 'pc') {
    return compassHeading(alpha, beta, gamma);
  } else {
    return alpha !== null ? Math.round((360 - alpha) % 360) : null;
  }
};

const getCardinalDirection = (heading: number | null): string => {
  if (heading === null) return 'N/A';
  
  const directions = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const index = Math.round(heading / 22.5) % 16;
  return directions[index];
};

// AbsoluteOrientationSensorの対応チェック
const checkAbsoluteOrientationSensorSupport = (): boolean => {
  return 'AbsoluteOrientationSensor' in window && typeof window.AbsoluteOrientationSensor === 'function';
};

// クォータニオンからコンパス方位を計算
const calculateCompassFromQuaternion = (quaternion: [number, number, number, number] | null): number | null => {
  if (!quaternion) return null;
  
  const [x, y, z, w] = quaternion;
  
  const yaw = Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z));
  
  let heading = -yaw * (180 / Math.PI);
  
  if (heading < 0) {
    heading += 360;
  }
  
  return Math.round(heading);
};

export function Welcome() {
  const [orientation, setOrientation] = useState<{
    alpha: number | null;
    beta: number | null;
    gamma: number | null;
  }>({
    alpha: null,
    beta: null,
    gamma: null,
  });
  const [quaternion, setQuaternion] = useState<[number, number, number, number] | null>(null);
  const [compassHeading, setCompassHeading] = useState<number | null>(null);
  const [permissionState, setPermissionState] = useState<'checking' | 'granted' | 'denied' | 'not-supported' | 'needs-permission' | 'no-sensor'>('checking');
  const [sensorType, setSensorType] = useState<SensorType>('unsupported');
  const [isListening, setIsListening] = useState(false);
  const sensorTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const listenerRef = useRef<((event: DeviceOrientationEvent) => void) | null>(null);
  const absoluteSensorRef = useRef<AbsoluteOrientationSensor | null>(null);
  const dataReceivedRef = useRef<boolean>(false);
  const retryCountRef = useRef<number>(0);

  useEffect(() => {
    const checkSupport = async () => {
      console.log('[Init] Checking sensor support...');
      
      // AbsoluteOrientationSensorの対応チェック
      if (checkAbsoluteOrientationSensorSupport()) {
        console.log('[Init] AbsoluteOrientationSensor supported');
        setSensorType('absolute-orientation');
        setPermissionState('needs-permission');
        return;
      }

      // DeviceOrientationEventのフォールバック
      if (!window.DeviceOrientationEvent) {
        console.log('[Init] DeviceOrientationEvent not supported');
        setSensorType('unsupported');
        setPermissionState('not-supported');
        return;
      }

      console.log('[Init] Using DeviceOrientationEvent');
      setSensorType('device-orientation');
      if (typeof (DeviceOrientationEvent as any).requestPermission === 'function') {
        console.log('[Init] DeviceOrientationEvent permission required');
        setPermissionState('needs-permission');
      } else {
        console.log('[Init] DeviceOrientationEvent permission not required, starting directly');
        setPermissionState('granted');
        startDeviceOrientationListening();
      }
    };


    checkSupport();

    return () => {
      console.log('[Cleanup] Component unmounting, cleaning up sensors...');
      
      // DeviceOrientationEventのクリーンアップ
      if (listenerRef.current) {
        window.removeEventListener('deviceorientation', listenerRef.current);
        listenerRef.current = null;
        console.log('[Cleanup] DeviceOrientationEvent listener removed');
      }
      
      // AbsoluteOrientationSensorのクリーンアップ
      if (absoluteSensorRef.current) {
        try {
          absoluteSensorRef.current.stop();
          console.log('[Cleanup] AbsoluteOrientationSensor stopped');
        } catch (error) {
          console.error('[Cleanup] Error stopping AbsoluteOrientationSensor:', error);
        }
        absoluteSensorRef.current = null;
      }
      
      // タイムアウトのクリア
      if (sensorTimeoutRef.current) {
        clearTimeout(sensorTimeoutRef.current);
        sensorTimeoutRef.current = null;
        console.log('[Cleanup] Timeout cleared');
      }
      
      // 状態のリセット
      setIsListening(false);
      dataReceivedRef.current = false;
      retryCountRef.current = 0;
    };
  }, []);

  // AbsoluteOrientationSensor用のリスナー開始
  const startAbsoluteOrientationSensorListening = () => {
    console.log('[AbsoluteOrientationSensor] Starting listener...');
    try {
      dataReceivedRef.current = false;
      const sensor = new window.AbsoluteOrientationSensor!({ frequency: 60 });
      absoluteSensorRef.current = sensor;
      console.log('[AbsoluteOrientationSensor] Sensor created successfully');

      const handleReading = () => {
        console.log('[AbsoluteOrientationSensor] Reading event received', sensor.quaternion);
        if (sensorTimeoutRef.current) {
          clearTimeout(sensorTimeoutRef.current);
          sensorTimeoutRef.current = null;
          console.log('[AbsoluteOrientationSensor] Timeout cleared - data received');
        }

        dataReceivedRef.current = true;
        if (sensor.quaternion) {
          setQuaternion(sensor.quaternion);
          const heading = calculateCompassFromQuaternion(sensor.quaternion);
          setCompassHeading(heading);
          console.log('[AbsoluteOrientationSensor] Data updated - quaternion:', sensor.quaternion, 'heading:', heading);
        }
      };

      const handleError = (event: Event) => {
        console.error('[AbsoluteOrientationSensor] Sensor error:', event);
        retryCountRef.current++;
        if (retryCountRef.current < 2) {
          console.log('[AbsoluteOrientationSensor] Retrying with DeviceOrientationEvent...');
          fallbackToDeviceOrientation();
        } else {
          setPermissionState('no-sensor');
        }
      };

      sensor.addEventListener('reading', handleReading);
      sensor.addEventListener('error', handleError);
      
      console.log('[AbsoluteOrientationSensor] Starting sensor...');
      sensor.start();
      setIsListening(true);
      console.log('[AbsoluteOrientationSensor] Sensor started, setting timeout...');

      sensorTimeoutRef.current = setTimeout(() => {
        console.log('[AbsoluteOrientationSensor] Timeout reached. Data received:', dataReceivedRef.current);
        if (!dataReceivedRef.current) {
          console.log('[AbsoluteOrientationSensor] No data received, falling back to DeviceOrientationEvent');
          fallbackToDeviceOrientation();
        }
      }, 3000);
    } catch (error) {
      console.error('[AbsoluteOrientationSensor] Failed to create sensor:', error);
      fallbackToDeviceOrientation();
    }
  };

  // DeviceOrientationEventへのフォールバック
  const fallbackToDeviceOrientation = () => {
    console.log('[Fallback] Switching to DeviceOrientationEvent');
    if (absoluteSensorRef.current) {
      try {
        absoluteSensorRef.current.stop();
        console.log('[Fallback] AbsoluteOrientationSensor stopped');
      } catch (error) {
        console.error('[Fallback] Error stopping AbsoluteOrientationSensor:', error);
      }
      absoluteSensorRef.current = null;
    }
    
    setSensorType('device-orientation');
    if (typeof (DeviceOrientationEvent as any).requestPermission === 'function') {
      setPermissionState('needs-permission');
      console.log('[Fallback] DeviceOrientationEvent permission required');
    } else {
      setPermissionState('granted');
      startDeviceOrientationListening();
      console.log('[Fallback] DeviceOrientationEvent started directly');
    }
  };

  // DeviceOrientationEvent用のリスナー開始
  const startDeviceOrientationListening = () => {
    console.log('[DeviceOrientationEvent] Starting listener...');
    dataReceivedRef.current = false;
    
    const handleOrientationChange = (event: DeviceOrientationEvent) => {
      console.log('[DeviceOrientationEvent] Orientation change:', {
        alpha: event.alpha,
        beta: event.beta,
        gamma: event.gamma,
        webkitCompassHeading: (event as any).webkitCompassHeading
      });
      
      if (sensorTimeoutRef.current) {
        clearTimeout(sensorTimeoutRef.current);
        sensorTimeoutRef.current = null;
        console.log('[DeviceOrientationEvent] Timeout cleared - data received');
      }

      if (event.alpha !== null || event.beta !== null || event.gamma !== null) {
        dataReceivedRef.current = true;
        setOrientation({
          alpha: event.alpha,
          beta: event.beta,
          gamma: event.gamma,
        });
        const heading = calculateCompassHeading(event.alpha, event.beta, event.gamma, (event as any).webkitCompassHeading);
        setCompassHeading(heading);
        console.log('[DeviceOrientationEvent] Data updated - heading:', heading);
      }
    };

    listenerRef.current = handleOrientationChange;
    window.addEventListener('deviceorientation', handleOrientationChange);
    setIsListening(true);
    console.log('[DeviceOrientationEvent] Event listener added, setting timeout...');

    sensorTimeoutRef.current = setTimeout(() => {
      console.log('[DeviceOrientationEvent] Timeout reached. Data received:', dataReceivedRef.current);
      if (!dataReceivedRef.current) {
        console.log('[DeviceOrientationEvent] No data received, marking as no-sensor');
        setPermissionState('no-sensor');
        if (listenerRef.current) {
          window.removeEventListener('deviceorientation', listenerRef.current);
          setIsListening(false);
        }
      }
    }, 3000);
  };

  // AbsoluteOrientationSensorの権限要求
  const requestAbsoluteOrientationSensorPermission = async () => {
    console.log('[AbsoluteOrientationSensor] Requesting permissions...');
    try {
      const permissions: CustomPermissionName[] = ['accelerometer', 'gyroscope', 'magnetometer'];
      console.log('[AbsoluteOrientationSensor] Checking permissions:', permissions);
      
      // 権限チェックよりも直接センサーを試行するアプローチ
      console.log('[AbsoluteOrientationSensor] Attempting direct sensor creation...');
      setPermissionState('granted');
      startAbsoluteOrientationSensorListening();
      
    } catch (error) {
      console.error('[AbsoluteOrientationSensor] Permission request failed:', error);
      console.log('[AbsoluteOrientationSensor] Falling back to DeviceOrientationEvent');
      fallbackToDeviceOrientation();
    }
  };

  // DeviceOrientationEventの権限要求
  const requestDeviceOrientationPermission = async () => {
    console.log('[DeviceOrientationEvent] Requesting permission...');
    if (typeof (DeviceOrientationEvent as any).requestPermission === 'function') {
      try {
        console.log('[DeviceOrientationEvent] Permission function available, requesting...');
        const permission = await (DeviceOrientationEvent as any).requestPermission();
        console.log('[DeviceOrientationEvent] Permission result:', permission);
        if (permission === 'granted') {
          setPermissionState('granted');
          startDeviceOrientationListening();
        } else {
          console.log('[DeviceOrientationEvent] Permission denied');
          setPermissionState('denied');
        }
      } catch (error) {
        console.error('[DeviceOrientationEvent] Permission request error:', error);
        setPermissionState('denied');
      }
    } else {
      console.log('[DeviceOrientationEvent] No permission function, starting directly');
      setPermissionState('granted');
      startDeviceOrientationListening();
    }
  };

  // センサータイプに応じた権限要求
  const requestPermission = async () => {
    console.log('[Permission] Request started for sensor type:', sensorType);
    retryCountRef.current = 0; // リトライカウンタをリセット
    
    if (sensorType === 'absolute-orientation') {
      await requestAbsoluteOrientationSensorPermission();
    } else if (sensorType === 'device-orientation') {
      await requestDeviceOrientationPermission();
    }
  };

  // AbsoluteOrientationSensorからDeviceOrientationEventへの手動切り替え
  const switchToDeviceOrientationEvent = async () => {
    console.log('[Manual Switch] Starting switch from AbsoluteOrientationSensor to DeviceOrientationEvent');
    
    try {
      if (absoluteSensorRef.current) {
        console.log('[Manual Switch] Stopping AbsoluteOrientationSensor');
        absoluteSensorRef.current.stop();
        absoluteSensorRef.current = null;
      }
      
      if (sensorTimeoutRef.current) {
        clearTimeout(sensorTimeoutRef.current);
        sensorTimeoutRef.current = null;
      }
      
      setIsListening(false);
      setQuaternion(null);
      setOrientation({ alpha: null, beta: null, gamma: null });
      setCompassHeading(null);
      dataReceivedRef.current = false;
      retryCountRef.current = 0;
      
      console.log('[Manual Switch] State reset complete');
      
      setSensorType('device-orientation');
      
      if (typeof (DeviceOrientationEvent as any).requestPermission === 'function') {
        console.log('[Manual Switch] DeviceOrientationEvent permission required');
        setPermissionState('needs-permission');
      } else {
        console.log('[Manual Switch] DeviceOrientationEvent starting directly');
        setPermissionState('granted');
        startDeviceOrientationListening();
      }
      
      console.log('[Manual Switch] Switch to DeviceOrientationEvent completed');
      
    } catch (error) {
      console.error('[Manual Switch] Error during switch:', error);
      setPermissionState('denied');
    }
  };


  return (
    <main className="flex items-center justify-center pt-16 pb-4">
      <div className="flex-1 flex flex-col items-center gap-8 min-h-0">
        <header className="flex flex-col items-center gap-4">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100">
            Device Orientation
          </h1>
        </header>
        
        <div className="max-w-[400px] w-full space-y-6 px-4">
          {permissionState === 'checking' && (
            <div className="text-center text-gray-600 dark:text-gray-400">
              Checking device orientation support...
            </div>
          )}
          
          {permissionState === 'not-supported' && (
            <div className="rounded-lg border border-red-200 p-6 dark:border-red-700 bg-red-50 dark:bg-red-900/20">
              <div className="text-center text-red-600 dark:text-red-400">
                Device orientation is not supported on this device/browser.
              </div>
            </div>
          )}

          {permissionState === 'needs-permission' && (
            <div className="rounded-lg border border-blue-200 p-6 dark:border-blue-700 bg-blue-50 dark:bg-blue-900/20 space-y-4">
              <div className="text-center text-blue-800 dark:text-blue-300">
                {sensorType === 'absolute-orientation' 
                  ? 'This device supports modern orientation sensing (AbsoluteOrientationSensor), but requires permission to access the sensors.'
                  : 'This device supports orientation sensing, but requires permission to access the sensors.'
                }
              </div>
              <div className="text-center text-sm text-blue-600 dark:text-blue-400 mb-2">
                Sensor Type: {sensorType === 'absolute-orientation' ? 'AbsoluteOrientationSensor' : 'DeviceOrientationEvent'}
              </div>
              <div className="text-center">
                <button
                  onClick={requestPermission}
                  className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 font-medium"
                >
                  Enable Orientation Sensing
                </button>
              </div>
            </div>
          )}
          
          {permissionState === 'denied' && (
            <div className="rounded-lg border border-red-200 p-6 dark:border-red-700 bg-red-50 dark:bg-red-900/20 space-y-4">
              <div className="text-center text-red-600 dark:text-red-400">
                Permission denied. Please grant permission to access device orientation.
              </div>
              <div className="text-center">
                <button
                  onClick={requestPermission}
                  className="px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-600"
                >
                  Try Again
                </button>
              </div>
            </div>
          )}

          {permissionState === 'no-sensor' && (
            <div className="rounded-lg border border-yellow-200 p-6 dark:border-yellow-700 bg-yellow-50 dark:bg-yellow-900/20">
              <div className="text-center text-yellow-800 dark:text-yellow-300">
                <div className="font-medium mb-2">No Motion Sensors Detected</div>
                <div className="text-sm">
                  This device appears to be a desktop computer or lacks motion sensors required for orientation detection.
                </div>
              </div>
            </div>
          )}
          
          {permissionState === 'granted' && (
            <div className="rounded-lg border border-gray-200 p-6 dark:border-gray-700 space-y-4">
              <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100 text-center mb-4">
                Device Orientation & Compass
              </h2>
              
              <div className="text-center text-sm text-gray-600 dark:text-gray-400 mb-4">
                Using: {sensorType === 'absolute-orientation' ? 'AbsoluteOrientationSensor' : 'DeviceOrientationEvent'}
              </div>
              
              <div className="space-y-6">
                <div className="bg-blue-50 dark:bg-blue-900/20 rounded-lg p-4 border border-blue-200 dark:border-blue-700">
                  <h3 className="text-lg font-semibold text-blue-800 dark:text-blue-300 mb-3 text-center">Compass Heading</h3>
                  <div className="space-y-2 text-lg">
                    <div className="flex justify-between">
                      <span className="text-blue-700 dark:text-blue-300">Direction:</span>
                      <span className="font-mono text-blue-900 dark:text-blue-100 font-bold">
                        {compassHeading !== null ? `${compassHeading}°` : 'N/A'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-blue-700 dark:text-blue-300">Cardinal:</span>
                      <span className="font-mono text-blue-900 dark:text-blue-100 font-bold">
                        {getCardinalDirection(compassHeading)}
                      </span>
                    </div>
                  </div>
                </div>

                {sensorType === 'absolute-orientation' && quaternion ? (
                  <div className="space-y-3 text-lg">
                    <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-3">Quaternion Values</h3>
                    <div className="flex justify-between">
                      <span className="text-gray-700 dark:text-gray-300">X:</span>
                      <span className="font-mono text-gray-900 dark:text-gray-100">
                        {quaternion[0].toFixed(4)}
                      </span>
                    </div>
                    
                    <div className="flex justify-between">
                      <span className="text-gray-700 dark:text-gray-300">Y:</span>
                      <span className="font-mono text-gray-900 dark:text-gray-100">
                        {quaternion[1].toFixed(4)}
                      </span>
                    </div>
                    
                    <div className="flex justify-between">
                      <span className="text-gray-700 dark:text-gray-300">Z:</span>
                      <span className="font-mono text-gray-900 dark:text-gray-100">
                        {quaternion[2].toFixed(4)}
                      </span>
                    </div>
                    
                    <div className="flex justify-between">
                      <span className="text-gray-700 dark:text-gray-300">W:</span>
                      <span className="font-mono text-gray-900 dark:text-gray-100">
                        {quaternion[3].toFixed(4)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 text-lg">
                    <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-3">Raw Rotation Values</h3>
                    <div className="flex justify-between">
                      <span className="text-gray-700 dark:text-gray-300">Alpha (Z-axis):</span>
                      <span className="font-mono text-gray-900 dark:text-gray-100">
                        {orientation.alpha !== null ? `${orientation.alpha.toFixed(1)}°` : 'N/A'}
                      </span>
                    </div>
                    
                    <div className="flex justify-between">
                      <span className="text-gray-700 dark:text-gray-300">Beta (X-axis):</span>
                      <span className="font-mono text-gray-900 dark:text-gray-100">
                        {orientation.beta !== null ? `${orientation.beta.toFixed(1)}°` : 'N/A'}
                      </span>
                    </div>
                    
                    <div className="flex justify-between">
                      <span className="text-gray-700 dark:text-gray-300">Gamma (Y-axis):</span>
                      <span className="font-mono text-gray-900 dark:text-gray-100">
                        {orientation.gamma !== null ? `${orientation.gamma.toFixed(1)}°` : 'N/A'}
                      </span>
                    </div>
                  </div>
                )}
              </div>
              
              <div className="text-sm text-gray-500 dark:text-gray-400 text-center mt-4">
                {isListening ? 'Listening for orientation changes...' : 'Not listening'}
              </div>
              
              {/* AbsoluteOrientationSensor使用時の切り替えボタン */}
              {sensorType === 'absolute-orientation' && (
                <div className="border-t border-gray-200 dark:border-gray-600 pt-4 mt-4">
                  <div className="bg-yellow-50 dark:bg-yellow-900/20 rounded-lg p-4 border border-yellow-200 dark:border-yellow-700">
                    <h4 className="text-sm font-medium text-yellow-800 dark:text-yellow-300 mb-2 text-center">
                      Sensor Comparison
                    </h4>
                    <div className="text-xs text-yellow-700 dark:text-yellow-400 mb-3 text-center">
                      Switch to DeviceOrientationEvent API for comparison or troubleshooting
                    </div>
                    <div className="text-center">
                      <button
                        onClick={switchToDeviceOrientationEvent}
                        className="px-4 py-2 bg-yellow-600 text-white rounded-lg hover:bg-yellow-700 dark:bg-yellow-500 dark:hover:bg-yellow-600 text-sm font-medium transition-colors"
                      >
                        Switch to DeviceOrientationEvent
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
