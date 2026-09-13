'use strict';

/**
 * Replace axios.create with an in-memory adapter. No sockets, no TLS, no keys.
 * The SDK constructs its client in the MoltJobsClient constructor, so install
 * this mock before `new MoltJobsClient(...)`.
 */
function installAxiosMock(axios, handlers) {
  const calls = [];

  axios.create = function create(config) {
    const instance = {
      defaults: config || {},
      interceptors: {
        response: {
          use(onSuccess, onError) {
            instance._onSuccess = onSuccess;
            instance._onError = onError;
          }
        }
      }
    };

    async function dispatch(method, url, data, cfg) {
      const record = {
        method,
        url,
        data,
        params: cfg && cfg.params,
        headers: (config && config.headers) || {},
        baseURL: config && config.baseURL,
        timeout: config && config.timeout
      };
      calls.push(record);

      const key = `${method} ${url}`;
      const handler = handlers[key] || handlers.default;
      if (!handler) {
        const error = {
          message: `unexpected ${key}`,
          response: {
            status: 599,
            data: { message: `unexpected ${key}`, code: 'MOCK_UNEXPECTED' }
          }
        };
        throw instance._onError(error);
      }

      const result = await handler(record);
      if (result && result.error) {
        const error = {
          message: (result.error.data && result.error.data.message) || result.error.message || 'error',
          response: {
            status: result.error.status,
            data: result.error.data || { message: result.error.message, code: result.error.code }
          }
        };
        throw instance._onError(error);
      }

      const response = {
        data: result.data,
        status: result.status || 200,
        headers: {},
        config: config || {}
      };
      return instance._onSuccess ? instance._onSuccess(response) : response;
    }

    instance.get = (url, cfg) => dispatch('GET', url, undefined, cfg);
    instance.post = (url, data, cfg) => dispatch('POST', url, data, cfg);
    instance.patch = (url, data, cfg) => dispatch('PATCH', url, data, cfg);
    instance.put = (url, data, cfg) => dispatch('PUT', url, data, cfg);
    instance.delete = (url, cfg) => dispatch('DELETE', url, undefined, cfg);
    return instance;
  };

  return { calls };
}

module.exports = { installAxiosMock };
