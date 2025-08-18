import { useState, useEffect, useRef } from "react";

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
  const [compassHeading, setCompassHeading] = useState<number | null>(null);
  const [permissionState, setPermissionState] = useState<'checking' | 'granted' | 'denied' | 'not-supported' | 'needs-permission' | 'no-sensor'>('checking');
  const [isListening, setIsListening] = useState(false);
  const sensorTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const listenerRef = useRef<((event: DeviceOrientationEvent) => void) | null>(null);

  useEffect(() => {
    const checkSupport = () => {
      if (!window.DeviceOrientationEvent) {
        setPermissionState('not-supported');
        return;
      }

      if (typeof (DeviceOrientationEvent as any).requestPermission === 'function') {
        setPermissionState('needs-permission');
      } else {
        setPermissionState('granted');
        startListening();
      }
    };

    const startListening = () => {
      const handleOrientationChange = (event: DeviceOrientationEvent) => {
        if (sensorTimeoutRef.current) {
          clearTimeout(sensorTimeoutRef.current);
          sensorTimeoutRef.current = null;
        }

        if (event.alpha !== null || event.beta !== null || event.gamma !== null) {
          setOrientation({
            alpha: event.alpha,
            beta: event.beta,
            gamma: event.gamma,
          });
          setCompassHeading(calculateCompassHeading(event.alpha, event.beta, event.gamma, (event as any).webkitCompassHeading));
        }
      };

      listenerRef.current = handleOrientationChange;
      window.addEventListener('deviceorientation', handleOrientationChange);
      setIsListening(true);

      sensorTimeoutRef.current = setTimeout(() => {
        if (orientation.alpha === null && orientation.beta === null && orientation.gamma === null) {
          setPermissionState('no-sensor');
          if (listenerRef.current) {
            window.removeEventListener('deviceorientation', listenerRef.current);
            setIsListening(false);
          }
        }
      }, 3000);
    };

    checkSupport();

    return () => {
      if (listenerRef.current) {
        window.removeEventListener('deviceorientation', listenerRef.current);
      }
      if (sensorTimeoutRef.current) {
        clearTimeout(sensorTimeoutRef.current);
      }
    };
  }, []);

  const requestPermission = async () => {
    if (typeof (DeviceOrientationEvent as any).requestPermission === 'function') {
      try {
        const permission = await (DeviceOrientationEvent as any).requestPermission();
        if (permission === 'granted') {
          setPermissionState('granted');
          startListening();
        } else {
          setPermissionState('denied');
        }
      } catch (error) {
        setPermissionState('denied');
      }
    }
  };

  const startListening = () => {
    const handleOrientationChange = (event: DeviceOrientationEvent) => {
      if (sensorTimeoutRef.current) {
        clearTimeout(sensorTimeoutRef.current);
        sensorTimeoutRef.current = null;
      }

      if (event.alpha !== null || event.beta !== null || event.gamma !== null) {
        setOrientation({
          alpha: event.alpha,
          beta: event.beta,
          gamma: event.gamma,
        });
        setCompassHeading(calculateCompassHeading(event.alpha, event.beta, event.gamma, (event as any).webkitCompassHeading));
      }
    };

    listenerRef.current = handleOrientationChange;
    window.addEventListener('deviceorientation', handleOrientationChange);
    setIsListening(true);

    sensorTimeoutRef.current = setTimeout(() => {
      if (orientation.alpha === null && orientation.beta === null && orientation.gamma === null) {
        setPermissionState('no-sensor');
        if (listenerRef.current) {
          window.removeEventListener('deviceorientation', listenerRef.current);
          setIsListening(false);
        }
      }
    }, 3000);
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
                This device supports orientation sensing, but requires permission to access the sensors.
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
              </div>
              
              <div className="text-sm text-gray-500 dark:text-gray-400 text-center mt-4">
                {isListening ? 'Listening for orientation changes...' : 'Not listening'}
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
