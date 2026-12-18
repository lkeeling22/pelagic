/**
 * PowerShell that prints the default output device's peak level (0..1) ~60 times a second.
 *
 * It is embedded here and passed with -EncodedCommand rather than shipped as a .ps1 file:
 * Marketplace DRM can encrypt plugin files, and an inline command also needs no
 * execution-policy override. It compiles a small C# COM wrapper with Add-Type, so no
 * separate executable is needed (Smart App Control blocks unsigned ones).
 */
export const AUDIO_METER_SCRIPT = String.raw`
# Prints the peak level (0..1) of the default Windows audio output device, ~60 times a second,
# one number per line on stdout. Used by the Ball Pit plugin to drive the visualizer.
#
# It runs inside Windows PowerShell (signed, built into Windows) and compiles a small C# COM
# wrapper with Add-Type, so it needs no separately built executable.

$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @'
using System;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Threading;

namespace BallPit
{
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    class MMDeviceEnumeratorCom { }

    [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator
    {
        [PreserveSig] int EnumAudioEndpoints(int dataFlow, int stateMask, out IntPtr devices);
        [PreserveSig] int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice device);
    }

    [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice
    {
        [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
    }

    [Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioMeterInformation
    {
        [PreserveSig] int GetPeakValue(out float peak);
    }

    public static class Meter
    {
        const int eRender = 0;
        const int eMultimedia = 1;
        const int CLSCTX_ALL = 23;

        static IAudioMeterInformation Open()
        {
            var enumerator = (IMMDeviceEnumerator)new MMDeviceEnumeratorCom();
            IMMDevice device;
            if (enumerator.GetDefaultAudioEndpoint(eRender, eMultimedia, out device) != 0 || device == null) return null;
            Guid iid = typeof(IAudioMeterInformation).GUID;
            object meter;
            if (device.Activate(ref iid, CLSCTX_ALL, IntPtr.Zero, out meter) != 0) return null;
            return (IAudioMeterInformation)meter;
        }

        [DllImport("winmm.dll")] static extern uint timeBeginPeriod(uint period);

        public static void Run(int intervalMs)
        {
            // Default Windows timer resolution (~15.6 ms) would halve the sample rate.
            timeBeginPeriod(1);
            var output = Console.Out;
            IAudioMeterInformation meter = null;
            var reopenAt = DateTime.MinValue;

            while (true)
            {
                // Re-open the default device every 2 s so switching outputs (e.g. to headphones) is followed.
                if (DateTime.UtcNow >= reopenAt)
                {
                    try { meter = Open(); } catch { meter = null; }
                    reopenAt = DateTime.UtcNow.AddSeconds(2);
                }

                float peak = 0f;
                if (meter != null && meter.GetPeakValue(out peak) != 0)
                {
                    peak = 0f;
                    meter = null;
                    reopenAt = DateTime.MinValue;
                }

                // Throws once the parent closes the pipe, which ends the process.
                output.WriteLine(peak.ToString("0.000", CultureInfo.InvariantCulture));
                output.Flush();
                Thread.Sleep(intervalMs);
            }
        }
    }
}
'@

try {
    [BallPit.Meter]::Run(16)
} catch {
    exit 0
}
`;
